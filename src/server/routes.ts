import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import sharp from 'sharp';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { JobRegistry } from './jobs.ts';
import type { Store } from './store/store.ts';
import { StoreError } from './store/store.ts';
import { importPhotoFile } from './media/images.ts';
import { relinkPhotos } from './media/relink.ts';
import { cutoutImage, mattingStatus } from './media/matting.ts';
import { loadCityGeoIndex } from './geoIndex.ts';
import { collectPhotoRefs, removePhotoReferences } from './media/refs.ts';
import { renderAlbumPdf, pdfSuggestedName } from './media/pdf.ts';
import { backupFilePath, exportBackup, restoreBackup } from './backup.ts';
import { buildPostcard, noteFallbackMonthDay, upcomingReminders } from '../shared/reminders.ts';
import {
  dateKeyOf,
  localDateKeyFromIso,
  nowIso,
  todayKey,
  yearOf,
} from '../shared/dates.ts';
import type {
  AlbumStyle,
  Exhibition,
  ExhibitionItem,
  HomeData,
  ImportCitySuggestion,
  Location,
  Note,
  Photo,
  SourceModule,
  Sticker,
  Wall,
  WallItem,
} from '../shared/types.ts';
import { buildAlbumPages, normalizeAlbumLayout, normalizePageRatio, PAGE_PRESETS } from '../shared/albumLayout.ts';
import { normalizeCoverPreset } from '../shared/coverPresets.ts';
import { normalizeFootprintColors } from '../shared/footprintMap.ts';
import { normalizeHexColor } from '../shared/color.ts';
import { normalizeFontFamily } from '../shared/fonts.ts';
import {
  normalizeAlbumCoverColor,
  normalizeAlbumCoverColors,
  normalizeAlbumPaper,
  normalizeAlbumRecord,
  normalizeAlbumTypography,
  normalizeSpineTexts,
} from '../shared/albumModel.ts';
import { normalizeExhibitionSpace, normalizeSpaceTextures } from '../shared/exhibitionSpace.ts';
import {
  clampCoordinate,
  clampScale,
  HALL_MAX_COUNT,
  HALL_MAX_WALLS,
  ITEM_MAX_COUNT,
  ITEM_MIN_SIZE,
  normalizeFrame,
} from '../shared/exhibition.ts';
import {
  activeWall,
  clampPaperOpacity,
  clampPolaroidDatePosition,
  clampWallLineWidth,
  clampWallScale,
  clampWallShape,
  createWall,
  defaultShapeVertices,
  isWallPolygonKind,
  nextWallName,
  normalizeCustomPapers,
  normalizePaperColor,
  normalizePaperImage,
  normalizePolaroidCaptionSize,
  normalizePolaroidDateSize,
  normalizePolaroidPhotoPad,
  normalizePolaroidTexture,
  normalizeWallName,
  normalizeShapePoints,
  normalizeShapeVertices,
  normalizeShapeRotation,
  normalizeWall,
  normalizeWallColor,
  normalizeWallpaper,
  normalizeWallGradient,
  normalizeWallPolaroidDate,
  normalizeWallPoint,
  normalizeWallTextFontSize,
  shapeVertexCount,
  WALL_MAX_ITEMS,
  WALL_POLAROID_CAPTION_DEFAULT_X,
  WALL_POLAROID_CAPTION_DEFAULT_Y,
  WALL_POLAROID_DATE_DEFAULT_X,
  WALL_POLAROID_DATE_DEFAULT_Y,
  WALL_POLAROID_PAD_DEFAULT,
  WALL_TEXT_DEFAULT_COLOR,
  WALL_TEXT_DEFAULT_HEIGHT,
  WALL_TEXT_DEFAULT_WIDTH,
  WALL_TEXT_MAX_LENGTH,
  WALL_PAPER_OPACITY_DEFAULT,
  WALL_SHAPE_FILL,
  WALL_SHAPE_STROKE,
  normalizeWallColor,
  normalizeWallGradient,
} from '../shared/wall.ts';

export interface RouteContext {
  store: Store;
  jobs: JobRegistry;
}

const SOURCE_MODULES: SourceModule[] = ['album', 'exhibition', 'wall', 'footprint', 'home', 'drawer'];
const ALBUM_STYLES: AlbumStyle[] = ['editorial', 'gallery', 'diary', 'cinema'];
/** 贴纸抠图的单张图片上限：再大的图缩到 1600 长边也不会更清晰，只会白白吃内存。 */
const CUTOUT_MAX_BYTES = 24 * 1024 * 1024;
/** 存进贴纸库的 PNG 上限（抠图结果已经缩到 1600 长边） */
const STICKER_MAX_BYTES = 12 * 1024 * 1024;

function bad(message: string, code = 'BAD_REQUEST'): never {
  throw new StoreError(code, message, 400);
}

/**
 * 影集排版文字的颜色与渐变：只要显式带了 color 或 colorGradient，
 * 纯色必须是 #rrggbb、渐变必须有合法方向与两个合法颜色；任一非法整批拒绝（400），不落盘。
 */
function assertAlbumLayoutGradients(input: unknown): void {
  if (!Array.isArray(input)) return;
  for (const rawPage of input) {
    if (!rawPage || typeof rawPage !== 'object') continue;
    const elements = (rawPage as { elements?: unknown }).elements;
    if (!Array.isArray(elements)) continue;
    for (const rawEl of elements) {
      if (!rawEl || typeof rawEl !== 'object') continue;
      const el = rawEl as { kind?: unknown; color?: unknown; colorGradient?: unknown };
      if (el.kind !== 'text') continue;
      if (el.color !== undefined && el.color !== null && !normalizeWallColor(el.color)) {
        bad('文字颜色必须是 #rrggbb');
      }
      if (el.colorGradient !== undefined && !normalizeWallGradient(el.colorGradient)) {
        bad('文字渐变需包含合法的两个颜色与方向');
      }
    }
  }
}

function asString(value: unknown, field: string): string {
  if (typeof value !== 'string') bad(`${field} 必须是字符串`);
  return value;
}

function activePhotos(store: Store): Photo[] {
  return store.state.photos.filter((p) => !p.deletedAt);
}

/** 可选数值字段：缺省或非法时返回 undefined，避免把 NaN 写进数据文件。 */
function optionalNumber(value: unknown, min: number, max: number): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const n = Number(value);
  if (!Number.isFinite(n)) return undefined;
  return Math.round(Math.min(max, Math.max(min, n)) * 10000) / 10000;
}

/** 可选文本字段：去掉首尾空格并截断，空串视为未填。 */
function optionalText(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.trim().slice(0, maxLength);
  return text ? text : undefined;
}

/** 校验并校正一面墙的作品列表；照片必须仍然存在。 */
function parseExhibitionItems(items: Record<string, unknown>[], photos: Photo[]) {
  if (items.length > ITEM_MAX_COUNT) bad(`一面墙最多挂 ${ITEM_MAX_COUNT} 件作品`);
  const photosById = new Map(photos.map((p) => [p.id, p]));
  return items.map((item) => {
    const photoId = asString(item.photoId, 'photoId');
    if (!photosById.has(photoId)) bad('要挂的照片不存在或已被删除');
    const x = Number(item.x);
    const y = Number(item.y);
    const scale = Number(item.scale);
    if ([x, y, scale].some((n) => Number.isNaN(n))) bad('展厅作品坐标不合法');
    const parsed: ExhibitionItem = {
      id: typeof item.id === 'string' && item.id ? item.id : randomUUID(),
      photoId,
      frame: normalizeFrame(item.frame),
      x: clampCoordinate(x),
      y: clampCoordinate(y),
      scale: clampScale(scale),
      label: typeof item.label === 'string' ? item.label.slice(0, 80) : '',
      z: Number.isFinite(Number(item.z)) ? Number(item.z) : 1,
    };
    // 用户拖拽调整过的相框宽高与展签位置
    const w = optionalNumber(item.w, ITEM_MIN_SIZE, 1);
    const h = optionalNumber(item.h, ITEM_MIN_SIZE, 1);
    if (w !== undefined && h !== undefined) {
      parsed.w = w;
      parsed.h = h;
    }
    const labelX = optionalNumber(item.labelX, 0, 1);
    const labelY = optionalNumber(item.labelY, 0, 1);
    const labelSize = optionalNumber(item.labelSize, 8, 32);
    if (labelX !== undefined) parsed.labelX = labelX;
    if (labelY !== undefined) parsed.labelY = labelY;
    if (labelSize !== undefined) parsed.labelSize = labelSize;
    const title = optionalText(item.title, 60);
    const artist = optionalText(item.artist, 40);
    const year = optionalText(item.year, 20);
    const description = optionalText(item.description, 400);
    if (title) parsed.title = title;
    if (artist) parsed.artist = artist;
    if (year) parsed.year = year;
    if (description) parsed.description = description;
    return parsed;
  });
}

function buildHome(store: Store): HomeData {
  const photos = activePhotos(store);
  const today = todayKey();
  const recentPhotos = [...photos]
    .sort((a, b) => b.importedAt.localeCompare(a.importedAt))
    .slice(0, 12);
  const recentNotes = [...store.state.notes]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 3);
  const lit = store.state.locations.filter((l) => l.lit);
  const lastCity =
    lit
      .slice()
      .sort((a, b) => {
        const av = a.visits.slice().sort().pop() ?? '';
        const bv = b.visits.slice().sort().pop() ?? '';
        return bv.localeCompare(av);
      })[0]?.cityName ?? null;

  return {
    appName: store.state.app.appName,
    recentPhotos,
    recentNotes,
    postcard: buildPostcard(photos, today, store.state.calendar.hidden),
    reminders: upcomingReminders(store.state.notes, today, 3),
    footprint: { litCount: lit.length, lastCity },
    counts: {
      photos: photos.length,
      notes: store.state.notes.length,
      albums: store.state.albums.length,
      cities: lit.length,
    },
  };
}

export async function registerRoutes(app: FastifyInstance, ctx: RouteContext): Promise<void> {
  const { store, jobs } = ctx;
  const photosRoot = store.paths.root;

  app.get('/api/health', async () => ({
    ok: true,
    dataDir: store.root,
    readOnly: store.readOnly,
    schemaVersion: store.state.app.schemaVersion,
  }));
  app.get('/api/bootstrap', async () => ({
    app: store.state.app,
    dataDir: store.root,
    counts: {
      photos: activePhotos(store).length,
      notes: store.state.notes.length,
      albums: store.state.albums.length,
      cities: store.state.locations.filter((l) => l.lit).length,
    },
    alerts: store.alerts,
    readOnly: store.readOnly,
  }));

  app.patch('/api/app', async (req) => {
    const body = (req.body ?? {}) as {
      appName?: unknown;
      footprintColors?: unknown;
      appFont?: unknown;
      toolbarHintSeen?: unknown;
      appTextScale?: unknown;
      appTextColor?: unknown;
    };
    if (body.appName !== undefined) {
      const name = asString(body.appName, 'appName').trim();
      if (!name || name.length > 40) bad('应用名需为 1～40 个字符');
      await store.setAppName(name);
    }
    if (body.appFont !== undefined) {
      if (body.appFont === null || body.appFont === '') {
        await store.setAppFont(null);
      } else {
        const font = normalizeFontFamily(body.appFont);
        if (!font) bad('字体需为内置字体或 serif / sans');
        await store.setAppFont(font);
      }
    }
    if (body.toolbarHintSeen === true) await store.markToolbarHintSeen();
    if (body.appTextScale !== undefined) {
      const scale = Number(body.appTextScale);
      if (!Number.isFinite(scale)) bad('文字大小需为数字');
      await store.setAppTextScale(scale);
    }
    if (body.appTextColor !== undefined) {
      if (body.appTextColor === null || body.appTextColor === '') {
        await store.setAppTextColor(null);
      } else {
        const color = normalizeHexColor(body.appTextColor);
        if (!color) bad('文字颜色需为 #rrggbb');
        await store.setAppTextColor(color);
      }
    }
    if (body.footprintColors !== undefined) {
      const colors = normalizeFootprintColors(body.footprintColors);
      if (!colors) bad('足迹配色需为三个 #rrggbb 颜色');
      await store.setFootprintColors(colors);
    }
    return { app: store.state.app };
  });

  app.get('/api/home', async () => buildHome(store));

  // ---------------- 照片 ----------------
  app.post('/api/photos/import', async (req, reply) => {
    if (store.readOnly) throw new StoreError('DATA_READONLY', store.readOnlyMessage ?? '只读模式', 503);
    const parts = req.files();
    const tempFiles: { tempPath: string; name: string; mime: string; size: number }[] = [];
    await mkdir(store.paths.tmp, { recursive: true });

    for await (const part of parts) {
      if (!part.filename) continue;
      const safeName = path.basename(part.filename);
      const tempPath = path.join(store.paths.tmp, `${randomUUID()}${path.extname(safeName)}`);
      await pipeline(part.file, createWriteStream(tempPath));
      if (part.file.truncated) {
        await unlink(tempPath).catch(() => undefined);
        throw new StoreError('FILE_TOO_LARGE', `文件过大：${safeName}`, 413);
      }
      const info = await stat(tempPath);
      tempFiles.push({ tempPath, name: safeName, mime: part.mimetype, size: info.size });
    }

    if (tempFiles.length === 0) bad('没有收到文件');

    const job = jobs.create(tempFiles.length);
    const geo = await loadCityGeoIndex();
    reply.status(202);
    setImmediate(async () => {
      const imported: Photo[] = [];
      const photoIds: string[] = [];
      const suggestions = new Map<string, ImportCitySuggestion>();
      let locatedPhotos = 0;
      let unlocatedPhotos = 0;
      let unmatchedPhotos = 0;
      for (const file of tempFiles) {
        try {
          const outcome = await importPhotoFile(store, file.tempPath, file.name, file.mime, file.size, imported);
          job.done += 1;
          if (outcome.status === 'imported' && outcome.photo) {
            imported.push(outcome.photo);
            photoIds.push(outcome.photo.id);
            job.imported += 1;
            const gps = outcome.gps ?? null;
            if (!gps) {
              unlocatedPhotos += 1;
            } else {
              const match = geo.resolve(gps.lng, gps.lat);
              if (!match) {
                unmatchedPhotos += 1;
              } else {
                locatedPhotos += 1;
                const code = match.city.code;
                const entry = suggestions.get(code) ?? {
                  cityCode: code,
                  cityName: match.city.nameZh,
                  province: match.city.province,
                  countryName: match.city.country || '中国',
                  lng: match.city.lng,
                  lat: match.city.lat,
                  match: match.kind,
                  photoIds: [],
                  photoCount: 0,
                  visits: [],
                };
                entry.photoIds.push(outcome.photo.id);
                entry.photoCount = entry.photoIds.length;
                const visit = outcome.photo.takenAt.slice(0, 10);
                if (/^\d{4}-\d{2}-\d{2}$/.test(visit) && !entry.visits.includes(visit)) {
                  entry.visits.push(visit);
                }
                suggestions.set(code, entry);
              }
            }
          } else if (outcome.status === 'duplicate') {
            job.duplicates += 1;
            // 重复照片也要回传已有的 id，才能定位到用户这次选中的那张，而不是库里的“最新照片”
            if (outcome.photo) photoIds.push(outcome.photo.id);
          } else {
            job.failures.push({ name: file.name, reason: outcome.reason ?? '未知原因' });
          }
        } catch (err) {
          job.done += 1;
          job.failures.push({ name: file.name, reason: (err as Error).message });
          await unlink(file.tempPath).catch(() => undefined);
        }
      }
      job.locatedPhotos = locatedPhotos;
      job.unlocatedPhotos = unlocatedPhotos;
      job.unmatchedPhotos = unmatchedPhotos;
      job.photoIds = photoIds;
      job.locationSuggestions = [...suggestions.values()]
        .map((entry) => ({ ...entry, visits: [...entry.visits].sort() }))
        .sort((a, b) => b.photoCount - a.photoCount || a.cityName.localeCompare(b.cityName, 'zh-Hans-CN'));
      try {
        if (imported.length > 0) {
          await store.update(['photos'], (draft) => {
            draft.photos.push(...imported);
          });
        }
        job.status = 'done';
      } catch (err) {
        job.status = 'failed';
        job.error = (err as Error).message;
      }
    });

    return { jobId: job.id };
  });

  app.get('/api/jobs/:id', async (req) => {
    const { id } = req.params as { id: string };
    const job = jobs.get(id);
    if (!job) throw new StoreError('JOB_NOT_FOUND', '任务不存在或已过期', 404);
    return job;
  });

  app.get('/api/photos', async (req) => {
    const query = req.query as Record<string, string | undefined>;
    if (query.ids) {
      const ids = new Set(query.ids.split(',').filter(Boolean));
      const items = activePhotos(store).filter((p) => ids.has(p.id));
      return { items, total: items.length, offset: 0, limit: items.length, hasMore: false };
    }
    const offset = Math.max(0, Number(query.offset ?? 0) || 0);
    const limit = Math.min(500, Math.max(1, Number(query.limit ?? 120) || 120));
    const all = activePhotos(store).sort(
      (a, b) => b.takenAt.localeCompare(a.takenAt) || b.importedAt.localeCompare(a.importedAt),
    );
    const items = all.slice(offset, offset + limit);
    return { items, total: all.length, offset, limit, hasMore: offset + limit < all.length };
  });

  app.get('/api/photos/:id', async (req) => {
    const { id } = req.params as { id: string };
    const photo = store.state.photos.find((p) => p.id === id);
    if (!photo) throw new StoreError('PHOTO_NOT_FOUND', '照片不存在', 404);
    return photo;
  });

  app.get('/api/photos/:id/notes', async (req) => {
    const { id } = req.params as { id: string };
    return store.state.notes
      .filter((n) => n.photoIds.includes(id))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  });

  app.get('/api/photos/:id/refs', async (req) => {
    const { id } = req.params as { id: string };
    if (!store.state.photos.some((p) => p.id === id)) {
      throw new StoreError('PHOTO_NOT_FOUND', '照片不存在', 404);
    }
    const refs = collectPhotoRefs(store.state, id);
    return { count: refs.length, refs };
  });

  app.delete('/api/photos/:id', async (req) => {
    const { id } = req.params as { id: string };
    const query = req.query as { force?: string };
    const photo = store.state.photos.find((p) => p.id === id);
    if (!photo) throw new StoreError('PHOTO_NOT_FOUND', '照片不存在', 404);

    const refs = collectPhotoRefs(store.state, id);
    if (refs.length > 0 && query.force !== '1') {
      throw Object.assign(new StoreError('PHOTO_IN_USE', '这张照片仍被引用', 409), { refs });
    }

    const trashDir = await store.allocateTrashDir();
    const moved: { from: string; to: string }[] = [];
    const files = [photo.originalPath, photo.thumbs['240'], photo.thumbs['640'], photo.thumbs['1600']];
    for (const rel of files) {
      const from = path.join(photosRoot, ...rel.split('/'));
      const to = path.join(trashDir, path.basename(rel));
      try {
        await rename(from, to);
        moved.push({ from, to });
      } catch {
        // 文件缺失不阻断删除
      }
    }

    try {
      await store.update(
        ['photos', 'notes', 'albums', 'exhibitions', 'wall', 'locations'],
        (draft) => {
          removePhotoReferences(draft, id);
          draft.photos = draft.photos.filter((p) => p.id !== id);
        },
      );
    } catch (err) {
      for (const item of moved) {
        await rename(item.to, item.from).catch(() => undefined);
      }
      throw err;
    }

    return {
      ok: true,
      removed: refs.length,
      affectedModules: [...new Set(refs.map((r) => r.label.split(' · ')[0]))],
    };
  });

  /** 把已导入的照片整理为硬链接：在用户指定的原图文件夹里按内容哈希找回原图，替换数据目录里的副本 */
  app.post('/api/photos/relink', async (req) => {
    if (store.readOnly) throw new StoreError('DATA_READONLY', store.readOnlyMessage ?? '只读模式', 503);
    const body = (req.body ?? {}) as { folder?: unknown };
    const folder = asString(body.folder, 'folder').trim();
    if (!folder) bad('请填写原图所在的文件夹');
    const abs = path.resolve(folder);
    const info = await stat(abs).catch(() => null);
    if (!info?.isDirectory()) bad('文件夹不存在或不可访问');
    return relinkPhotos(store, abs);
  });

  app.get('/media/thumb/:id/:size', async (req, reply) => {
    const { id, size } = req.params as { id: string; size: string };
    if (!['240', '640', '1600'].includes(size)) bad('缩略图尺寸不支持');
    const photo = store.state.photos.find((p) => p.id === id);
    if (!photo) throw new StoreError('PHOTO_NOT_FOUND', '照片不存在', 404);
    const abs = path.join(photosRoot, ...photo.thumbs[size as '240'].split('/'));
    return sendImage(reply, abs, 'image/webp');
  });

  app.get('/media/original/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const photo = store.state.photos.find((p) => p.id === id);
    if (!photo) throw new StoreError('PHOTO_NOT_FOUND', '照片不存在', 404);
    const abs = path.join(photosRoot, ...photo.originalPath.split('/'));
    return sendImage(reply, abs, photo.mimeType || 'application/octet-stream');
  });

  // ---------------- 随笔 ----------------
  app.get('/api/notes', async (req) => {
    const query = req.query as { photoId?: string; limit?: string };
    let notes = [...store.state.notes];
    if (query.photoId) notes = notes.filter((n) => n.photoIds.includes(query.photoId!));
    notes.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const limit = query.limit ? Math.max(1, Number(query.limit)) : notes.length;
    return notes.slice(0, limit);
  });

  app.get('/api/notes/:id', async (req) => {
    const { id } = req.params as { id: string };
    const note = store.state.notes.find((n) => n.id === id);
    if (!note) throw new StoreError('NOTE_NOT_FOUND', '随笔不存在', 404);
    return note;
  });

  app.post('/api/notes', async (req, reply) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const text = asString(body.text ?? '', 'text');
    if (!text.trim()) bad('随笔内容不能为空');
    const photoIds = Array.isArray(body.photoIds) ? body.photoIds.filter((v): v is string => typeof v === 'string') : [];
    const sourceModule = SOURCE_MODULES.includes(body.sourceModule as SourceModule)
      ? (body.sourceModule as SourceModule)
      : 'home';
    const now = nowIso();
    const note: Note = {
      id: randomUUID(),
      text,
      createdAt: now,
      updatedAt: now,
      photoIds,
      sourceModule,
      calendarReminder: null,
    };
    const reminderInput = body.calendarReminder as
      | { enabled?: boolean; month?: number; day?: number; repeatYearly?: boolean }
      | undefined;
    if (reminderInput?.enabled) {
      const fallback = noteFallbackMonthDay(note);
      note.calendarReminder = {
        enabled: true,
        month: reminderInput.month ?? fallback.month,
        day: reminderInput.day ?? fallback.day,
        repeatYearly: true,
      };
    }
    await store.update(['notes'], (draft) => {
      draft.notes.push(note);
    });
    reply.status(201);
    return note;
  });

  app.patch('/api/notes/:id', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as Record<string, unknown>;
    const existing = store.state.notes.find((n) => n.id === id);
    if (!existing) throw new StoreError('NOTE_NOT_FOUND', '随笔不存在', 404);

    await store.update(['notes'], (draft) => {
      const note = draft.notes.find((n) => n.id === id)!;
      if (typeof body.text === 'string') {
        if (!body.text.trim()) bad('随笔内容不能为空');
        note.text = body.text;
      }
      if (Array.isArray(body.photoIds)) {
        note.photoIds = body.photoIds.filter((v): v is string => typeof v === 'string');
      }
      if (body.calendarReminder !== undefined) {
        const input = body.calendarReminder as
          | { enabled?: boolean; month?: number; day?: number; repeatYearly?: boolean }
          | null;
        if (!input || input.enabled === false) {
          note.calendarReminder = null;
        } else {
          const fallback = noteFallbackMonthDay(note);
          note.calendarReminder = {
            enabled: true,
            month: input.month ?? note.calendarReminder?.month ?? fallback.month,
            day: input.day ?? note.calendarReminder?.day ?? fallback.day,
            repeatYearly: true,
          };
        }
      }
      if (body.fontFamily !== undefined) {
        const family = normalizeFontFamily(body.fontFamily);
        if (family) note.fontFamily = family;
        else delete note.fontFamily;
      }
      if (typeof body.bold === 'boolean') {
        if (body.bold) note.bold = true;
        else delete note.bold;
      }
      note.updatedAt = nowIso();
    });
    return store.state.notes.find((n) => n.id === id);
  });

  app.delete('/api/notes/:id', async (req) => {
    const { id } = req.params as { id: string };
    if (!store.state.notes.some((n) => n.id === id)) {
      throw new StoreError('NOTE_NOT_FOUND', '随笔不存在', 404);
    }
    await store.update(['notes', 'wall', 'locations'], (draft) => {
      draft.notes = draft.notes.filter((n) => n.id !== id);
      for (const wall of draft.wall.walls) {
        wall.items = wall.items.filter((item) => !(item.type === 'note' && item.noteId === id));
        for (const item of wall.items) {
          if (item.type === 'polaroid' && item.noteId === id) item.noteId = null;
        }
      }
      for (const location of draft.locations) {
        location.noteIds = location.noteIds.filter((nid) => nid !== id);
      }
    });
    return { ok: true };
  });

  // ---------------- 影集 ----------------
  app.get('/api/albums', async () => {
    return [...store.state.albums].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  });

  app.get('/api/albums/:id', async (req) => {
    const { id } = req.params as { id: string };
    const album = store.state.albums.find((a) => a.id === id);
    if (!album) throw new StoreError('ALBUM_NOT_FOUND', '影集不存在', 404);
    const pages = buildAlbumPages({
      album,
      photos: activePhotos(store),
      notes: store.state.notes,
      includeNotes: true,
    });
    return { album, pages };
  });

  app.post('/api/albums', async (req, reply) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const title = asString(body.title ?? '', 'title').trim();
    if (!title) bad('影集标题不能为空');
    const photoIds = Array.isArray(body.photoIds)
      ? body.photoIds.filter((v): v is string => typeof v === 'string')
      : [];
    if (photoIds.length === 0) bad('影集至少需要一张照片');
    const stylePreset = ALBUM_STYLES.includes(body.stylePreset as AlbumStyle)
      ? (body.stylePreset as AlbumStyle)
      : 'editorial';
    const typography = normalizeAlbumTypography(body.typography);
    assertAlbumLayoutGradients(body.layout);
    const now = nowIso();
    const album = normalizeAlbumRecord({
      id: randomUUID(),
      title,
      coverPhotoId: typeof body.coverPhotoId === 'string' ? body.coverPhotoId : photoIds[0],
      photoIds,
      stylePreset,
      typography,
      layout: normalizeAlbumLayout(body.layout),
      pageRatio: normalizePageRatio(body.pageRatio),
      coverPreset: normalizeCoverPreset(body.coverPreset),
      coverColor: normalizeAlbumCoverColor(body.coverColor),
      coverColors: normalizeAlbumCoverColors(body.coverColors),
      spineTexts: normalizeSpineTexts(body.spineTexts),
      paper: normalizeAlbumPaper(body.paper),
      createdAt: now,
      updatedAt: now,
      lastExportAt: null,
    });
    await store.update(['albums'], (draft) => {
      draft.albums.push(album);
    });
    reply.status(201);
    return album;
  });

  app.patch('/api/albums/:id', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (!store.state.albums.some((a) => a.id === id)) {
      throw new StoreError('ALBUM_NOT_FOUND', '影集不存在', 404);
    }
    // 整批拒绝：校验放在任何写入之前，非法颜色/渐变不会产生半套数据。
    if ('layout' in body) assertAlbumLayoutGradients(body.layout);
    await store.update(['albums'], (draft) => {
      const album = draft.albums.find((a) => a.id === id)!;
      if (typeof body.title === 'string' && body.title.trim()) album.title = body.title.trim();
      if (Array.isArray(body.photoIds)) {
        album.photoIds = body.photoIds.filter((v): v is string => typeof v === 'string');
      }
      if (typeof body.coverPhotoId === 'string' || body.coverPhotoId === null) {
        album.coverPhotoId = body.coverPhotoId as string | null;
      }
      if (ALBUM_STYLES.includes(body.stylePreset as AlbumStyle)) {
        album.stylePreset = body.stylePreset as AlbumStyle;
      }
      if (body.typography) album.typography = normalizeAlbumTypography(body.typography);
      if ('layout' in body) album.layout = normalizeAlbumLayout(body.layout);
      if ('pageRatio' in body) album.pageRatio = normalizePageRatio(body.pageRatio);
      if ('coverPreset' in body) album.coverPreset = normalizeCoverPreset(body.coverPreset);
      if ('coverColor' in body) album.coverColor = normalizeAlbumCoverColor(body.coverColor);
      if ('coverColors' in body) album.coverColors = normalizeAlbumCoverColors(body.coverColors);
      if ('spineTexts' in body) album.spineTexts = normalizeSpineTexts(body.spineTexts);
      if ('paper' in body) album.paper = normalizeAlbumPaper(body.paper);
      album.updatedAt = nowIso();
      // 书名是唯一正式命名：改书名后封面刊名同步更新，书脊也引用同一个书名。
      const index = draft.albums.findIndex((entry) => entry.id === id);
      draft.albums[index] = normalizeAlbumRecord(album as unknown as Record<string, unknown>);
    });
    return store.state.albums.find((a) => a.id === id);
  });

  app.delete('/api/albums/:id', async (req) => {
    const { id } = req.params as { id: string };
    if (!store.state.albums.some((a) => a.id === id)) {
      throw new StoreError('ALBUM_NOT_FOUND', '影集不存在', 404);
    }
    await store.update(['albums'], (draft) => {
      draft.albums = draft.albums.filter((a) => a.id !== id);
    });
    return { ok: true };
  });

  app.post('/api/albums/:id/export', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as Record<string, unknown>;
    const preset = body.preset === 'square' ? 'square' : 'a4';
    const includeNotes = body.includeNotes !== false;
    const album = store.state.albums.find((a) => a.id === id);
    if (!album) throw new StoreError('ALBUM_NOT_FOUND', '影集不存在', 404);

    const bytes = await renderAlbumPdf({
      album,
      photos: activePhotos(store),
      notes: store.state.notes,
      includeNotes,
      pagePreset: preset,
      photosDir: store.root,
    });

    const fileName = `${album.id.slice(0, 8)}-${preset}-${Date.now()}.pdf`;
    await mkdir(store.paths.exports, { recursive: true });
    await writeFile(path.join(store.paths.exports, fileName), bytes);
    await store.update(['albums'], (draft) => {
      const target = draft.albums.find((a) => a.id === id);
      if (target) target.lastExportAt = nowIso();
    });

    return {
      fileId: fileName,
      fileName: pdfSuggestedName(album.title, preset),
      downloadUrl: `/api/exports/${fileName}`,
      bytes: bytes.length,
      preset: PAGE_PRESETS[preset].label,
    };
  });

  app.get('/api/exports/:file', async (req, reply) => {
    const { file } = req.params as { file: string };
    if (!/^[a-zA-Z0-9-]+\.pdf$/.test(file)) bad('文件名不合法');
    const abs = path.join(store.paths.exports, file);
    const info = await stat(abs).catch(() => null);
    if (!info) throw new StoreError('EXPORT_NOT_FOUND', '导出文件不存在', 404);
    reply.header('Content-Type', 'application/pdf');
    reply.header('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file)}`);
    return reply.send(createReadStream(abs));
  });

  // ---------------- 展厅 ----------------
  // 旧接口：把第一间展厅的第一面墙投影成 items，保持兼容
  app.get('/api/exhibitions/main', async () => {
    const hall = store.state.exhibitions[0];
    // 作品展已下线；已有展厅数据被清空后，旧接口返回空清单而不是报错
    if (!hall) return { items: [] };
    return { ...hall, items: hall.walls[0]?.items ?? [] };
  });

  app.patch('/api/exhibitions/main', async (req) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const existing = store.state.exhibitions[0];
    if (!existing) throw new StoreError('HALL_NOT_FOUND', '展厅不存在', 404);
    if (body.items !== undefined && !Array.isArray(body.items)) bad('items 必须是数组');
    const nextItems = Array.isArray(body.items)
      ? parseExhibitionItems(body.items as Record<string, unknown>[], activePhotos(store))
      : null;

    await store.update(['exhibitions'], (draft) => {
      const exhibition = draft.exhibitions[0];
      if (typeof body.name === 'string' && body.name.trim()) {
        exhibition.name = body.name.trim().slice(0, 24);
      }
      if (nextItems) exhibition.walls[0].items = nextItems;
      exhibition.updatedAt = nowIso();
    });
    const hall = store.state.exhibitions[0];
    return { ...hall, items: hall.walls[0]?.items ?? [] };
  });

  app.get('/api/exhibitions', async () => store.state.exhibitions);

  app.get('/api/exhibitions/:hallId', async (req) => {
    const { hallId } = req.params as { hallId: string };
    const hall = store.state.exhibitions.find((entry) => entry.id === hallId);
    if (!hall) throw new StoreError('HALL_NOT_FOUND', '展厅不存在', 404);
    return hall;
  });

  app.post('/api/exhibitions', async (req, reply) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (store.state.exhibitions.length >= HALL_MAX_COUNT) {
      bad(`最多建 ${HALL_MAX_COUNT} 间展厅`);
    }
    const id = randomUUID();
    const name =
      typeof body.name === 'string' && body.name.trim()
        ? body.name.trim().slice(0, 24)
        : `展厅 ${store.state.exhibitions.length + 1}`;
    const hall: Exhibition = {
      id,
      name,
      wallPaper: 'white',
      updatedAt: nowIso(),
      space: normalizeExhibitionSpace(body.space),
      textures: normalizeSpaceTextures(body.textures),
      walls: [{ id: `${id}-wall-1`, name: '墙面 1', items: [] }],
    };
    await store.update(['exhibitions'], (draft) => {
      draft.exhibitions.push(hall);
    });
    reply.code(201);
    return hall;
  });

  app.patch('/api/exhibitions/:hallId', async (req) => {
    const { hallId } = req.params as { hallId: string };
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (!store.state.exhibitions.some((entry) => entry.id === hallId)) {
      throw new StoreError('HALL_NOT_FOUND', '展厅不存在', 404);
    }
    await store.update(['exhibitions'], (draft) => {
      const hall = draft.exhibitions.find((entry) => entry.id === hallId);
      if (!hall) return;
      if (typeof body.name === 'string' && body.name.trim()) hall.name = body.name.trim().slice(0, 24);
      if ('space' in body) hall.space = normalizeExhibitionSpace(body.space);
      if ('textures' in body) hall.textures = normalizeSpaceTextures(body.textures);
      hall.updatedAt = nowIso();
    });
    return store.state.exhibitions.find((entry) => entry.id === hallId);
  });

  app.post('/api/exhibitions/:hallId/walls', async (req, reply) => {
    const { hallId } = req.params as { hallId: string };
    const body = (req.body ?? {}) as Record<string, unknown>;
    const hall = store.state.exhibitions.find((entry) => entry.id === hallId);
    if (!hall) throw new StoreError('HALL_NOT_FOUND', '展厅不存在', 404);
    if (hall.walls.length >= HALL_MAX_WALLS) bad(`一间展厅最多 ${HALL_MAX_WALLS} 面墙`);
    const wall = {
      id: randomUUID(),
      name:
        typeof body.name === 'string' && body.name.trim()
          ? body.name.trim().slice(0, 24)
          : `墙面 ${hall.walls.length + 1}`,
      items: [],
    };
    await store.update(['exhibitions'], (draft) => {
      draft.exhibitions.find((entry) => entry.id === hallId)?.walls.push(wall);
    });
    reply.code(201);
    return store.state.exhibitions.find((entry) => entry.id === hallId);
  });

  app.delete('/api/exhibitions/:hallId/walls/:wallId', async (req) => {
    const { hallId, wallId } = req.params as { hallId: string; wallId: string };
    const hall = store.state.exhibitions.find((entry) => entry.id === hallId);
    if (!hall) throw new StoreError('HALL_NOT_FOUND', '展厅不存在', 404);
    if (!hall.walls.some((wall) => wall.id === wallId)) {
      throw new StoreError('WALL_NOT_FOUND', '展墙不存在', 404);
    }
    if (hall.walls.length <= 1) bad('至少保留一面墙');
    await store.update(['exhibitions'], (draft) => {
      const targetHall = draft.exhibitions.find((entry) => entry.id === hallId);
      if (!targetHall) return;
      targetHall.walls = targetHall.walls.filter((wall) => wall.id !== wallId);
      targetHall.updatedAt = nowIso();
    });
    return store.state.exhibitions.find((entry) => entry.id === hallId);
  });

  app.put('/api/exhibitions/:hallId/walls/order', async (req) => {
    const { hallId } = req.params as { hallId: string };
    const body = (req.body ?? {}) as Record<string, unknown>;
    const hall = store.state.exhibitions.find((entry) => entry.id === hallId);
    if (!hall) throw new StoreError('HALL_NOT_FOUND', '展厅不存在', 404);
    if (!Array.isArray(body.wallIds)) bad('wallIds 必须是数组');
    const order = (body.wallIds as unknown[]).filter((id): id is string => typeof id === 'string');
    const known = new Set(hall.walls.map((wall) => wall.id));
    if (order.length !== known.size || order.some((id) => !known.has(id))) {
      bad('墙面顺序必须包含当前展厅的每一面墙');
    }
    await store.update(['exhibitions'], (draft) => {
      const targetHall = draft.exhibitions.find((entry) => entry.id === hallId);
      if (!targetHall) return;
      const byId = new Map(targetHall.walls.map((wall) => [wall.id, wall]));
      targetHall.walls = order.map((id) => byId.get(id)!).filter(Boolean);
      targetHall.updatedAt = nowIso();
    });
    return store.state.exhibitions.find((entry) => entry.id === hallId);
  });

  app.patch('/api/exhibitions/:hallId/walls/:wallId', async (req) => {
    const { hallId, wallId } = req.params as { hallId: string; wallId: string };
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (body.items !== undefined && !Array.isArray(body.items)) bad('items 必须是数组');
    const hall = store.state.exhibitions.find((entry) => entry.id === hallId);
    if (!hall) throw new StoreError('HALL_NOT_FOUND', '展厅不存在', 404);
    if (!hall.walls.some((wall) => wall.id === wallId)) {
      throw new StoreError('WALL_NOT_FOUND', '展墙不存在', 404);
    }
    const nextItems = Array.isArray(body.items)
      ? parseExhibitionItems(body.items as Record<string, unknown>[], activePhotos(store))
      : null;
    await store.update(['exhibitions'], (draft) => {
      const targetHall = draft.exhibitions.find((entry) => entry.id === hallId);
      const targetWall = targetHall?.walls.find((wall) => wall.id === wallId);
      if (!targetHall || !targetWall) return;
      if (nextItems) targetWall.items = nextItems;
      if (typeof body.name === 'string' && body.name.trim()) targetWall.name = body.name.trim().slice(0, 24);
      targetHall.updatedAt = nowIso();
    });
    return store.state.exhibitions.find((entry) => entry.id === hallId);
  });

  // ---------------- 贴纸（本地抠图） ----------------
  // 抠图只读、不写数据目录，只读模式下同样可用。
  app.get('/api/stickers/matting', async () => mattingStatus());

  app.post('/api/stickers/cutout', async (req) => {
    const part = await req.file();
    if (!part) bad('没有收到图片');
    if (!part.mimetype.startsWith('image/')) bad('只能处理图片文件');
    const buffer = await part.toBuffer();
    if (buffer.byteLength === 0) bad('图片是空的');
    if (buffer.byteLength > CUTOUT_MAX_BYTES) {
      throw new StoreError('FILE_TOO_LARGE', `图片超过 ${CUTOUT_MAX_BYTES / 1024 / 1024} MB 上限`, 413);
    }
    const result = await cutoutImage(buffer);
    return {
      ok: result.ok,
      reason: result.reason ?? null,
      width: result.width,
      height: result.height,
      coverage: Math.round(result.coverage * 10000) / 10000,
      durationMs: result.durationMs,
      inferenceMs: result.inferenceMs,
      png: `data:image/png;base64,${result.png.toString('base64')}`,
    };
  });

  // ---------------- 贴纸库 ----------------
  const stickerAbs = (rel: string) => path.join(store.root, ...rel.split('/'));

  app.get('/api/stickers', async () => ({
    items: [...store.state.stickers].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  }));

  app.post('/api/stickers', async (req) => {
    if (store.readOnly) throw new StoreError('DATA_READONLY', store.readOnlyMessage ?? '只读模式', 503);
    let buffer: Buffer | null = null;
    let name = '';
    let source: Sticker['source'] = 'cutout';
    for await (const part of req.parts()) {
      if (part.type === 'file') {
        if (!part.mimetype.startsWith('image/')) {
          part.file.resume();
          bad('贴纸只能是图片');
        }
        buffer = await part.toBuffer();
      } else if (part.fieldname === 'name') {
        name = String(part.value).slice(0, 40).trim();
      } else if (part.fieldname === 'source') {
        source = part.value === 'original' ? 'original' : 'cutout';
      }
    }
    if (!buffer || buffer.byteLength === 0) bad('没有收到贴纸图片');
    if (buffer.byteLength > STICKER_MAX_BYTES) {
      throw new StoreError('FILE_TOO_LARGE', `贴纸图片超过 ${STICKER_MAX_BYTES / 1024 / 1024} MB 上限`, 413);
    }
    // 统一转成 PNG，保证透明通道被保留
    const png = await sharp(buffer, { failOn: 'none' })
      .png()
      .toBuffer()
      .catch(() => null);
    const meta = png ? await sharp(png).metadata().catch(() => null) : null;
    if (!png || !meta?.width || !meta?.height) bad('无法读取贴纸图片');

    const id = randomUUID();
    const rel = `stickers/${id.slice(0, 2)}/${id.slice(2, 4)}/${id}.png`;
    const abs = stickerAbs(rel);
    await mkdir(path.dirname(abs), { recursive: true });
    await writeFile(abs, png);

    const sticker: Sticker = {
      id,
      name: name || `贴纸 ${store.state.stickers.length + 1}`,
      path: rel,
      width: meta.width,
      height: meta.height,
      createdAt: nowIso(),
      source,
    };
    try {
      await store.update(['stickers'], (draft) => {
        draft.stickers.push(sticker);
      });
    } catch (err) {
      await rm(abs, { force: true }).catch(() => undefined);
      throw err;
    }
    return { sticker };
  });

  app.patch('/api/stickers/:id', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { name?: unknown };
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 40) : '';
    if (!name) bad('贴纸名字需为 1～40 个字符');
    if (!store.state.stickers.some((entry) => entry.id === id)) {
      throw new StoreError('STICKER_NOT_FOUND', '贴纸不存在', 404);
    }
    await store.update(['stickers'], (draft) => {
      const target = draft.stickers.find((entry) => entry.id === id);
      if (target) target.name = name;
    });
    return { sticker: store.state.stickers.find((entry) => entry.id === id) };
  });

  app.delete('/api/stickers/:id', async (req) => {
    const { id } = req.params as { id: string };
    const sticker = store.state.stickers.find((entry) => entry.id === id);
    if (!sticker) throw new StoreError('STICKER_NOT_FOUND', '贴纸不存在', 404);
    let removedFromWalls = 0;
    await store.update(['stickers', 'wall'], (draft) => {
      draft.stickers = draft.stickers.filter((entry) => entry.id !== id);
      // 墙面上引用这张贴纸的位置一并清掉，避免留下空白或坏图
      for (const wall of draft.wall.walls) {
        const before = wall.items.length;
        wall.items = wall.items.filter(
          (item) => !(item.type === 'sticker' && item.stickerId === id),
        );
        removedFromWalls += before - wall.items.length;
      }
    });
    await rm(stickerAbs(sticker.path), { force: true }).catch(() => undefined);
    return { ok: true, removedFromWalls };
  });

  app.get('/media/sticker/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const sticker = store.state.stickers.find((entry) => entry.id === id);
    if (!sticker) throw new StoreError('STICKER_NOT_FOUND', '贴纸不存在', 404);
    return sendImage(reply, stickerAbs(sticker.path), 'image/png');
  });

  // ---------------- 随心贴 ----------------
  const wallCollection = () => {
    const active = activeWall(store.state.wall);
    return {
      ...active,
      wall: active,
      walls: store.state.wall.walls,
      currentWallId: store.state.wall.currentWallId,
      notes: store.state.notes,
    };
  };

  const normalizeWallBody = (body: Record<string, unknown>, target: Wall) => {
    const items = Array.isArray(body.items) ? (body.items as Record<string, unknown>[]) : null;
    if (!items) bad('items 必须是数组');
    if (items.length > WALL_MAX_ITEMS) bad(`一面墙最多贴 ${WALL_MAX_ITEMS} 件东西`);

    const photoIds = new Set(activePhotos(store).map((p) => p.id));
    const noteIds = new Set(store.state.notes.map((n) => n.id));
    const stickerIds = new Set(store.state.stickers.map((s) => s.id));
    const seen = new Set<string>();
    const normalized = items.map((item) => {
      const next = normalizeWallItem(item);
      if (seen.has(next.id)) bad('随心贴物品 id 重复');
      seen.add(next.id);
      if (next.type === 'note' && !noteIds.has(next.noteId)) bad('便签对应的随笔不存在');
      if (next.type === 'polaroid' && !photoIds.has(next.photoId)) bad('拍立得的照片不存在或已被删除');
      if (next.type === 'sticker' && !stickerIds.has(next.stickerId)) bad('贴纸不存在或已被删除');
      // 自定义纸张引用的图片被删掉时退回纯色纸，不阻断整面墙的保存
      if (next.type === 'note' && next.paperImage && !photoIds.has(next.paperImage)) {
        next.paperImage = null;
      }
      return next;
    });

    const hasBackground = 'backgroundImage' in body;
    const backgroundImage =
      typeof body.backgroundImage === 'string' && photoIds.has(body.backgroundImage)
        ? body.backgroundImage
        : null;
    const hasCustomPapers = Array.isArray(body.customPapers);
    const customPapers = normalizeCustomPapers(body.customPapers).filter((id) => photoIds.has(id));
    const customWallpapers = Array.isArray(body.customWallpapers)
      ? Array.from(
          new Set(
            body.customWallpapers
              .filter((id): id is string => typeof id === 'string')
              .filter((id) => photoIds.has(id)),
          ),
        )
      : target.customWallpapers ?? [];

    return {
      wallpaper: normalizeWallpaper(body.wallpaper ?? target.wallpaper),
      items: normalized,
      hasBackground,
      backgroundImage,
      hasCustomPapers,
      customPapers,
      customWallpapers: backgroundImage && !customWallpapers.includes(backgroundImage)
        ? [backgroundImage, ...customWallpapers]
        : customWallpapers,
    };
  };

  const findWall = (wallId: string) => {
    const wall = store.state.wall.walls.find((entry) => entry.wallId === wallId);
    if (!wall) bad('墙面不存在');
    return wall;
  };

  const persistWall = async (wallId: string, body: Record<string, unknown>) => {
    const target = findWall(wallId);
    const next = normalizeWallBody(body, target);
    await store.update(['wall'], (draft) => {
      const wall = draft.wall.walls.find((entry) => entry.wallId === wallId);
      if (!wall) return;
      wall.wallpaper = next.wallpaper;
      wall.items = next.items;
      if (next.hasBackground) wall.backgroundImage = next.backgroundImage;
      if (next.hasCustomPapers) wall.customPapers = next.customPapers;
      wall.customWallpapers = next.customWallpapers;
    });
    return wallCollection();
  };

  app.get('/api/wall', async () => wallCollection());

  // 兼容旧客户端：默认写当前墙面，带 wallId 时写指定墙面
  app.put('/api/wall', async (req) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const wallId = typeof body.wallId === 'string' ? body.wallId : store.state.wall.currentWallId;
    return persistWall(wallId, body);
  });

  app.put('/api/walls/current', async (req) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (typeof body.wallId !== 'string') bad('wallId 必须是字符串');
    const wall = findWall(body.wallId);
    await store.update(['wall'], (draft) => {
      draft.wall.currentWallId = wall.wallId;
    });
    return wallCollection();
  });

  app.put('/api/walls/:wallId', async (req) => {
    const { wallId } = req.params as { wallId: string };
    const body = (req.body ?? {}) as Record<string, unknown>;
    return persistWall(wallId, body);
  });

  app.post('/api/walls', async (req) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const wallId = `wall-${randomUUID()}`;
    // 新建墙面时可以直接命名；没给名字就沿用「墙面 N」
    const named = normalizeWallName(body.name);
    await store.update(['wall'], (draft) => {
      draft.wall.walls.push(createWall(wallId, named ?? nextWallName(draft.wall.walls)));
      draft.wall.currentWallId = wallId;
    });
    return wallCollection();
  });

  // 只改墙面名字：不动便签、墙纸与坐标，改名后页签立即显示新名称
  app.patch('/api/walls/:wallId', async (req) => {
    const { wallId } = req.params as { wallId: string };
    findWall(wallId);
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (!('name' in body)) bad('缺少墙面名称');
    const name = normalizeWallName(body.name);
    await store.update(['wall'], (draft) => {
      const wall = draft.wall.walls.find((entry) => entry.wallId === wallId);
      if (wall) wall.name = name;
    });
    return wallCollection();
  });

  app.delete('/api/walls/:wallId', async (req) => {
    const { wallId } = req.params as { wallId: string };
    findWall(wallId);
    if (store.state.wall.walls.length <= 1) bad('最后一面墙不能删除');
    await store.update(['wall'], (draft) => {
      draft.wall.walls = draft.wall.walls.filter((entry) => entry.wallId !== wallId);
      if (draft.wall.currentWallId === wallId) draft.wall.currentWallId = draft.wall.walls[0].wallId;
    });
    return wallCollection();
  });

  // ---------------- 日历 ----------------
  app.get('/api/calendar', async (req) => {
    const query = req.query as { month?: string; year?: string };
    const hidden = store.state.calendar.hidden;
    const hiddenSet = new Set(hidden.map((h) => `${h.photoId}@${h.date}`));
    const photos = activePhotos(store).filter((p) => !hiddenSet.has(`${p.id}@${dateKeyOf(p.takenAt)}`));

    if (query.year) {
      const year = Number(query.year);
      if (!Number.isInteger(year) || year < 1900 || year > 2200) bad('年份不合法');
      const months = Array.from({ length: 12 }, (_, i) => ({
        month: i + 1,
        photoCount: 0,
        reminderCount: 0,
        photoDays: [] as number[],
        reminderDays: [] as number[],
      }));
      for (const photo of photos) {
        const key = dateKeyOf(photo.takenAt);
        if (yearOf(key) === year) {
          const slot = months[Number(key.slice(5, 7)) - 1];
          slot.photoCount += 1;
          const day = Number(key.slice(8, 10));
          if (!slot.photoDays.includes(day)) slot.photoDays.push(day);
        }
      }
      for (const note of store.state.notes) {
        const r = note.calendarReminder;
        if (r?.enabled && r.repeatYearly) {
          const slot = months[r.month - 1];
          slot.reminderCount += 1;
          if (!slot.reminderDays.includes(r.day)) slot.reminderDays.push(r.day);
        }
      }
      for (const slot of months) {
        slot.photoDays.sort((a, b) => a - b);
        slot.reminderDays.sort((a, b) => a - b);
      }
      return {
        view: 'year',
        year,
        months,
        hidden: hidden.filter((h) => h.date.startsWith(`${year}-`)),
      };
    }

    const month = query.month ?? todayKey().slice(0, 7);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) bad('月份格式应为 YYYY-MM');
    const days = new Map<
      string,
      { photoIds: string[]; reminderNoteIds: string[]; notes: Note[] }
    >();
    const ensure = (key: string) => {
      if (!days.has(key)) days.set(key, { photoIds: [], reminderNoteIds: [], notes: [] });
      return days.get(key)!;
    };
    const addNoteToDay = (key: string, note: Note) => {
      const slot = ensure(key);
      if (!slot.notes.some((n) => n.id === note.id)) slot.notes.push(note);
    };
    for (const photo of photos) {
      const key = dateKeyOf(photo.takenAt);
      if (key.slice(0, 7) === month) ensure(key).photoIds.push(photo.id);
    }
    for (const note of store.state.notes) {
      const reminder = note.calendarReminder;
      if (reminder?.enabled && reminder.repeatYearly) {
        const key = `${month.slice(0, 4)}-${String(reminder.month).padStart(2, '0')}-${String(
          reminder.day,
        ).padStart(2, '0')}`;
        if (key.slice(0, 7) === month) {
          ensure(key).reminderNoteIds.push(note.id);
          addNoteToDay(key, note);
        }
      }
      const createdKey = localDateKeyFromIso(note.createdAt);
      if (createdKey.slice(0, 7) === month) addNoteToDay(createdKey, note);
    }

    const photoById = new Map(photos.map((p) => [p.id, p]));
    const allPhotoById = new Map(activePhotos(store).map((p) => [p.id, p]));
    return {
      view: 'month',
      month,
      days: [...days.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, value]) => ({
          date,
          photoIds: value.photoIds,
          photos: value.photoIds.map((id) => photoById.get(id)!).filter(Boolean),
          reminderNoteIds: value.reminderNoteIds,
          notes: value.notes.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
        })),
      hidden: hidden
        .filter((h) => h.date.slice(0, 7) === month)
        .map((h) => ({ ...h, photo: allPhotoById.get(h.photoId) ?? null })),
    };
  });

  app.get('/api/calendar/reminders', async (req) => {
    const query = req.query as { limit?: string };
    const limit = Math.min(20, Math.max(1, Number(query.limit ?? 8) || 8));
    return upcomingReminders(store.state.notes, todayKey(), limit);
  });

  app.get('/api/calendar/postcard', async () => ({
    postcard: buildPostcard(activePhotos(store), todayKey(), store.state.calendar.hidden),
    shownOn: store.state.app.ui.lastPostcardShownOn,
    today: todayKey(),
  }));

  app.post('/api/calendar/postcard/seen', async () => {
    await store.markPostcardShown(todayKey());
    return { ok: true };
  });

  app.post('/api/calendar/hide', async (req) => {
    const body = (req.body ?? {}) as { photoId?: unknown; date?: unknown };
    const photoId = asString(body.photoId, 'photoId');
    const photo = store.state.photos.find((p) => p.id === photoId);
    if (!photo) throw new StoreError('PHOTO_NOT_FOUND', '照片不存在', 404);
    const date = typeof body.date === 'string' ? body.date : dateKeyOf(photo.takenAt);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) bad('日期格式应为 YYYY-MM-DD');
    await store.update(['calendar'], (draft) => {
      if (!draft.calendar.hidden.some((h) => h.photoId === photoId && h.date === date)) {
        draft.calendar.hidden.push({ photoId, date, hiddenAt: nowIso() });
      }
    });
    return { ok: true };
  });

  app.delete('/api/calendar/hide/:photoId', async (req) => {
    const { photoId } = req.params as { photoId: string };
    const query = req.query as { date?: string };
    if (query.date !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(query.date)) bad('日期格式应为 YYYY-MM-DD');
    await store.update(['calendar'], (draft) => {
      draft.calendar.hidden = draft.calendar.hidden.filter(
        (h) => !(h.photoId === photoId && (!query.date || h.date === query.date)),
      );
    });
    return { ok: true };
  });

  // ---------------- 足迹 ----------------
  app.get('/api/locations', async () => ({
    locations: store.state.locations,
    notes: [...store.state.notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
  }));

  app.post('/api/locations', async (req, reply) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const cityName = asString(body.cityName ?? '', 'cityName').trim();
    if (!cityName) bad('城市名不能为空');
    const lng = Number(body.lng);
    const lat = Number(body.lat);
    if (!Number.isFinite(lng) || !Number.isFinite(lat) || lng < -180 || lng > 180 || lat < -90 || lat > 90) {
      bad('经纬度不合法');
    }
    const visit = typeof body.visit === 'string' ? body.visit : todayKey();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(visit)) bad('到访日期格式应为 YYYY-MM-DD');
    const cityCode = typeof body.cityCode === 'string' && body.cityCode ? body.cityCode : `custom:${cityName}`;

    const existing = store.state.locations.find((l) => l.cityCode === cityCode);
    if (existing) {
      await store.update(['locations'], (draft) => {
        const target = draft.locations.find((l) => l.cityCode === cityCode)!;
        target.lit = true;
        if (!target.visits.includes(visit)) target.visits.push(visit);
      });
      reply.status(200);
      return store.state.locations.find((l) => l.cityCode === cityCode);
    }

    const location: Location = {
      id: randomUUID(),
      cityName,
      countryName: typeof body.countryName === 'string' ? body.countryName : '中国',
      cityCode,
      lng,
      lat,
      visits: [visit],
      photoIds: [],
      noteIds: [],
      lit: true,
    };
    await store.update(['locations'], (draft) => {
      draft.locations.push(location);
    });
    reply.status(201);
    return location;
  });

  /**
   * 导入照片后确认点亮城市：照片与日期都由服务端自己算，
   * 客户端只提交「城市编码 + 照片 id」，避免把坐标或日期写歪。
   * 已存在的城市保留自定义颜色，只补点亮状态、到访日期与照片。
   */
  app.post('/api/locations/from-import', async (req) => {
    if (store.readOnly) throw new StoreError('DATA_READONLY', store.readOnlyMessage ?? '只读模式', 503);
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (!Array.isArray(body.cities) || body.cities.length === 0) bad('没有选择要写入足迹的城市');

    const geo = await loadCityGeoIndex();
    const photos = new Map(activePhotos(store).map((p) => [p.id, p]));
    const seen = new Set<string>();
    const entries: { cityCode: string; photoIds: string[]; visits: string[] }[] = [];

    for (const raw of body.cities) {
      if (!raw || typeof raw !== 'object') bad('城市参数不合法');
      const item = raw as Record<string, unknown>;
      const cityCode = asString(item.cityCode ?? '', 'cityCode').trim();
      if (!cityCode) bad('缺少城市编码');
      if (seen.has(cityCode)) bad('同一城市不要重复提交');
      seen.add(cityCode);
      if (!geo.cityByCode(cityCode)) bad(`城市不在城市库里：${cityCode}`);
      if (!Array.isArray(item.photoIds)) bad('照片列表不合法');
      const photoIds = [...new Set(item.photoIds.filter((id): id is string => typeof id === 'string'))];
      if (photoIds.length === 0) bad('每座城市至少要关联一张照片');
      const visits = new Set<string>();
      for (const photoId of photoIds) {
        const photo = photos.get(photoId);
        if (!photo) bad('关联的照片不存在');
        const visit = photo.takenAt.slice(0, 10);
        if (/^\d{4}-\d{2}-\d{2}$/.test(visit)) visits.add(visit);
      }
      entries.push({ cityCode, photoIds, visits: [...visits].sort() });
    }

    const resolved = entries.map((entry) => ({ ...entry, city: geo.cityByCode(entry.cityCode)! }));
    let created = 0;
    let updated = 0;
    await store.update(['locations'], (draft) => {
      for (const entry of resolved) {
        const visitList = entry.visits.length > 0 ? entry.visits : [todayKey()];
        const existing = draft.locations.find((l) => l.cityCode === entry.cityCode);
        if (existing) {
          existing.lit = true;
          existing.visits = [...new Set([...existing.visits, ...visitList])].sort();
          existing.photoIds = [...new Set([...existing.photoIds, ...entry.photoIds])];
          updated += 1;
        } else {
          const location: Location = {
            id: randomUUID(),
            cityName: entry.city.nameZh,
            countryName: entry.city.country || '中国',
            cityCode: entry.cityCode,
            lng: entry.city.lng,
            lat: entry.city.lat,
            visits: visitList,
            photoIds: entry.photoIds,
            noteIds: [],
            lit: true,
          };
          draft.locations.push(location);
          created += 1;
        }
      }
    });

    const codes = new Set(entries.map((entry) => entry.cityCode));
    return {
      created,
      updated,
      locations: store.state.locations.filter((l) => codes.has(l.cityCode)),
    };
  });

  app.patch('/api/locations/:id', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (!store.state.locations.some((l) => l.id === id)) {
      throw new StoreError('LOCATION_NOT_FOUND', '城市不存在', 404);
    }
    let visits: string[] | null = null;
    if (Array.isArray(body.visits)) {
      visits = [...new Set(body.visits.filter((v): v is string => typeof v === 'string'))];
      if (visits.length === 0) bad('至少保留一个到访日期');
      if (visits.some((v) => !/^\d{4}-\d{2}-\d{2}$/.test(v))) bad('到访日期格式应为 YYYY-MM-DD');
      visits.sort();
    }
    let photoIds: string[] | null = null;
    if (Array.isArray(body.photoIds)) {
      photoIds = [...new Set(body.photoIds.filter((v): v is string => typeof v === 'string'))];
      const known = new Set(activePhotos(store).map((p) => p.id));
      if (photoIds.some((pid) => !known.has(pid))) bad('关联的照片不存在');
    }
    let noteIds: string[] | null = null;
    if (Array.isArray(body.noteIds)) {
      noteIds = [...new Set(body.noteIds.filter((v): v is string => typeof v === 'string'))];
      const known = new Set(store.state.notes.map((n) => n.id));
      if (noteIds.some((nid) => !known.has(nid))) bad('关联的随笔不存在');
    }
    // 单城颜色：只接受 #rrggbb；null 表示清除并跟随全局。非法值在落盘前拒绝。
    let color: string | null | undefined;
    if (body.color === null) {
      color = null;
    } else if (body.color !== undefined) {
      if (typeof body.color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(body.color.trim())) {
        bad('颜色格式应为 #rrggbb');
      }
      color = body.color.trim().toLowerCase();
    }
    await store.update(['locations'], (draft) => {
      const location = draft.locations.find((l) => l.id === id)!;
      if (visits) location.visits = visits;
      if (photoIds) location.photoIds = photoIds;
      if (noteIds) location.noteIds = noteIds;
      if (typeof body.lit === 'boolean') location.lit = body.lit;
      if (color !== undefined) location.color = color;
    });
    return store.state.locations.find((l) => l.id === id);
  });

  // ---------------- 备份 ----------------
  app.post('/api/backup/export', async () => {
    const result = await exportBackup(store);
    return {
      fileId: result.fileId,
      fileName: result.fileName,
      bytes: result.bytes,
      downloadUrl: `/api/backup/download/${result.fileId}`,
    };
  });

  app.get('/api/backup/download/:file', async (req, reply) => {
    const { file } = req.params as { file: string };
    const abs = backupFilePath(file);
    const info = await stat(abs).catch(() => null);
    if (!info) throw new StoreError('BACKUP_NOT_FOUND', '备份文件不存在或已过期', 404);
    const downloadName = `影像记忆备份-${file.replace('.zip', '')}.zip`;
    reply.header('Content-Type', 'application/zip');
    reply.header('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(downloadName)}`);
    return reply.send(createReadStream(abs));
  });

  app.post('/api/backup/restore', async (req) => {
    const file = await req.file();
    if (!file) bad('请选择备份包');
    const tmpPath = path.join(store.paths.tmp, `restore-${randomUUID()}.zip`);
    await mkdir(store.paths.tmp, { recursive: true });
    await pipeline(file.file, createWriteStream(tmpPath));
    try {
      if (file.file.truncated) throw new StoreError('FILE_TOO_LARGE', '备份包过大', 413);
      return await restoreBackup(store, tmpPath);
    } finally {
      await unlink(tmpPath).catch(() => undefined);
      await rm(tmpPath, { force: true }).catch(() => undefined);
    }
  });
}

function normalizeWallItem(item: Record<string, unknown>): WallItem {
  const type =
    item.type === 'polaroid'
      ? 'polaroid'
      : item.type === 'sticker'
        ? 'sticker'
        : item.type === 'shape'
          ? 'shape'
          : item.type === 'text'
            ? 'text'
            : 'note';
  const x = Number(item.x);
  const y = Number(item.y);
  const scale = Number(item.scale);
  const rotation = Number(item.rotation);
  if ([x, y, scale].some((n) => Number.isNaN(n))) bad('随心贴物品坐标不合法');
  const base = {
    id: typeof item.id === 'string' && item.id ? item.id : randomUUID(),
    x: normalizeWallPoint(x),
    y: normalizeWallPoint(y),
    scale: clampWallScale(scale),
    // 便签、拍立得、贴纸与图形都可以整圈旋转
    rotation: normalizeShapeRotation(rotation),
    zIndex: Number.isFinite(Number(item.zIndex)) ? Number(item.zIndex) : 1,
  };
  if (type === 'text') {
    if (typeof item.text !== 'string') bad('文本框内容不合法');
    const fontFamily =
      item.fontFamily === undefined ? undefined : normalizeFontFamily(item.fontFamily);
    if (item.fontFamily !== undefined && !fontFamily) bad('文本框字体不合法');
    const color =
      item.color === undefined ? WALL_TEXT_DEFAULT_COLOR : normalizeWallColor(item.color);
    if (!color) bad('文本框颜色需为 #rrggbb');
    // 渐变文字：方向与两个颜色都必须合法；非法时整批拒绝，不静默退回纯色
    const colorGradient =
      item.colorGradient === undefined ? undefined : normalizeWallGradient(item.colorGradient);
    if (item.colorGradient !== undefined && !colorGradient) {
      bad('文本框渐变需包含合法的两个颜色与方向');
    }
    return {
      ...base,
      type: 'text',
      text: item.text.slice(0, WALL_TEXT_MAX_LENGTH),
      fontFamily: fontFamily ?? 'serif',
      fontSize: normalizeWallTextFontSize(item.fontSize),
      color,
      ...(colorGradient ? { colorGradient } : {}),
      bold: Boolean(item.bold),
      width: clampWallShape(Number(item.width ?? WALL_TEXT_DEFAULT_WIDTH)),
      height: clampWallShape(Number(item.height ?? WALL_TEXT_DEFAULT_HEIGHT)),
    };
  }
  if (type === 'shape') {
    const kind = item.shape;
    if (
      kind !== 'rect' &&
      kind !== 'circle' &&
      kind !== 'arrow' &&
      kind !== 'line' &&
      kind !== 'brush' &&
      kind !== 'triangle' &&
      kind !== 'quad' &&
      kind !== 'trapezoid'
    ) {
      bad('图形类型不合法');
    }
    // 颜色必须是 #rrggbb；给了非法值就整批拒绝，由 store.update 之前抛错保证不落盘
    const strokeColor =
      item.strokeColor === undefined ? WALL_SHAPE_STROKE : normalizeWallColor(item.strokeColor);
    if (!strokeColor) bad('图形边框色需为 #rrggbb');
    const fillColor = item.fillColor === undefined ? WALL_SHAPE_FILL : normalizeWallColor(item.fillColor);
    if (!fillColor) bad('图形填充色需为 #rrggbb');
    const polygon = isWallPolygonKind(kind);
    const fillable = kind === 'rect' || kind === 'circle' || polygon;
    const shapeItem: WallItem = {
      ...base,
      type: 'shape',
      shape: kind,
      strokeColor,
      fillColor,
      fillEnabled: item.fillEnabled === undefined ? fillable : Boolean(item.fillEnabled),
      lineWidth: clampWallLineWidth(Number(item.lineWidth ?? 3)),
      // 所有图形都支持实线/虚线；未知值一律按实线保存
      lineStyle: item.lineStyle === 'dashed' ? 'dashed' : 'solid',
      width: clampWallShape(Number(item.width ?? 1)),
      height: clampWallShape(Number(item.height ?? 1)),
    };
    if (kind === 'line' || kind === 'brush') {
      const points = normalizeShapePoints(item.points);
      if (!points) bad('直线/画笔的轨迹不合法');
      shapeItem.points = points;
      shapeItem.fillEnabled = false;
    }
    if (polygon) {
      // 顶点允许拖出图形框；缺省时补上默认形状，非法值整批拒绝
      const vertices =
        item.vertices === undefined
          ? defaultShapeVertices(kind)
          : normalizeShapeVertices(item.vertices, shapeVertexCount(kind));
      if (!vertices) bad('三角形/四边形/梯形的顶点不合法');
      shapeItem.vertices = vertices;
    }
    return shapeItem;
  }
  if (type === 'sticker') {
    return {
      ...base,
      type: 'sticker',
      stickerId: asString(item.stickerId, 'stickerId'),
      width: clampWallShape(Number(item.width ?? 1)),
      height: clampWallShape(Number(item.height ?? 1)),
    };
  }
  if (type === 'polaroid') {
    // 底部文字字体与影集共用同一套内置字体；非法值直接忽略，保持默认衬线
    const captionFont = normalizeFontFamily(item.captionFont);
    const dateFont = normalizeFontFamily(item.dateFont);
    // 手填日期必须是合法日期文本；给了非法值就整批拒绝，不静默写坏数据
    const dateText =
      item.dateText === undefined || item.dateText === ''
        ? null
        : normalizeWallPolaroidDate(item.dateText);
    if (item.dateText !== undefined && item.dateText !== '' && !dateText) {
      bad('拍立得日期格式需为 YYYY.MM.DD');
    }
    // 日期颜色：给了就必须是 #rrggbb，非法值整批拒绝；缺省沿用相纸默认墨色
    const dateColor =
      item.dateColor === undefined ? undefined : normalizeWallColor(item.dateColor);
    if (item.dateColor !== undefined && !dateColor) {
      bad('拍立得日期颜色需为 #rrggbb');
    }
    // 日期渐变与文本框同规格：方向与两个颜色都必须合法，非法时整批拒绝
    const dateColorGradient =
      item.dateColorGradient === undefined
        ? undefined
        : normalizeWallGradient(item.dateColorGradient);
    if (item.dateColorGradient !== undefined && !dateColorGradient) {
      bad('拍立得日期渐变需包含合法的两个颜色与方向');
    }
    return {
      ...base,
      type: 'polaroid',
      photoId: asString(item.photoId, 'photoId'),
      noteId: typeof item.noteId === 'string' ? item.noteId : null,
      caption: typeof item.caption === 'string' ? item.caption.slice(0, 60) : '',
      width: clampWallShape(Number(item.width ?? 1)),
      height: clampWallShape(Number(item.height ?? 1)),
      ...(captionFont ? { captionFont } : {}),
      // 底部文字字号倍率：默认 1，非法值回退 1，放大不设上限
      ...(item.captionSize === undefined
        ? {}
        : { captionSize: normalizePolaroidCaptionSize(item.captionSize) }),
      // 未勾选“显示文字”时显式存 false；旧数据没有该字段时继续按显示处理
      ...(item.showCaption === false ? { showCaption: false } : {}),
      // 底部文字可自由拖动、旋转，位置缺省时由前端回落到默认点
      ...(item.captionX === undefined
        ? {}
        : { captionX: clampPolaroidDatePosition(item.captionX, WALL_POLAROID_CAPTION_DEFAULT_X) }),
      ...(item.captionY === undefined
        ? {}
        : { captionY: clampPolaroidDatePosition(item.captionY, WALL_POLAROID_CAPTION_DEFAULT_Y) }),
      ...(item.captionRotation === undefined
        ? {}
        : { captionRotation: normalizeShapeRotation(Number(item.captionRotation)) }),
      ...(item.showDate === true ? { showDate: true } : {}),
      ...(dateText ? { dateText } : {}),
      ...(dateFont ? { dateFont } : {}),
      ...(dateColor ? { dateColor } : {}),
      ...(dateColorGradient ? { dateColorGradient } : {}),
      // 字号倍率保留在拍立得上，关掉日期再打开也不用重调；旧数据没有就不写
      ...(item.dateSize === undefined
        ? {}
        : { dateSize: normalizePolaroidDateSize(item.dateSize) }),
      ...(item.dateRotation === undefined
        ? {}
        : { dateRotation: normalizeShapeRotation(Number(item.dateRotation)) }),
      // 照片四周留白各自独立；缺省不写，旧拍立得继续沿用默认留白
      ...(item.photoPadTop === undefined
        ? {}
        : { photoPadTop: normalizePolaroidPhotoPad(item.photoPadTop, WALL_POLAROID_PAD_DEFAULT.top) }),
      ...(item.photoPadRight === undefined
        ? {}
        : { photoPadRight: normalizePolaroidPhotoPad(item.photoPadRight, WALL_POLAROID_PAD_DEFAULT.right) }),
      ...(item.photoPadBottom === undefined
        ? {}
        : { photoPadBottom: normalizePolaroidPhotoPad(item.photoPadBottom, WALL_POLAROID_PAD_DEFAULT.bottom) }),
      ...(item.photoPadLeft === undefined
        ? {}
        : { photoPadLeft: normalizePolaroidPhotoPad(item.photoPadLeft, WALL_POLAROID_PAD_DEFAULT.left) }),
      // 相纸质感：缺省不写，旧拍立得继续按哑光渲染
      ...(item.paperTexture === undefined
        ? {}
        : { paperTexture: normalizePolaroidTexture(item.paperTexture) }),
      ...(item.showDate === true
        ? {
            dateX: clampPolaroidDatePosition(item.dateX, WALL_POLAROID_DATE_DEFAULT_X),
            dateY: clampPolaroidDatePosition(item.dateY, WALL_POLAROID_DATE_DEFAULT_Y),
          }
        : {}),
    };
  }
  return {
    ...base,
    type: 'note',
    noteId: asString(item.noteId, 'noteId'),
    paperColor: normalizePaperColor(item.paperColor),
    paperImage: normalizePaperImage(item.paperImage),
    paperOpacity: clampPaperOpacity(Number(item.paperOpacity ?? WALL_PAPER_OPACITY_DEFAULT)),
    width: clampWallShape(Number(item.width ?? 1)),
    height: clampWallShape(Number(item.height ?? 1)),
  };
}

async function sendImage(reply: FastifyReply, abs: string, type: string) {
  const info = await stat(abs).catch(() => null);
  if (!info) throw new StoreError('FILE_NOT_FOUND', '图片文件缺失', 404);
  reply.header('Content-Type', type);
  reply.header('Cache-Control', 'public, max-age=31536000, immutable');
  return reply.send(createReadStream(abs));
}
