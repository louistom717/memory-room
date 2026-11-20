import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, stat, unlink, writeFile as writeFileFs } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import exifr from 'exifr';
import sharp from 'sharp';
import type { Sharp } from 'sharp';
import type { Photo, TakenAtSource } from '../../shared/types.ts';
import { pad2 } from '../../shared/dates.ts';
import type { Store } from '../store/store.ts';
import { StoreError } from '../store/store.ts';
import { toPosix } from '../store/paths.ts';
import { linkOrCopy, type StorageMode } from './link.ts';

const THUMB_SIZES = [240, 640, 1600] as const;
const UNSUPPORTED_EXT = new Set([
  '.mp4', '.mov', '.avi', '.mkv', '.hevc', '.live', '.gif', '.raw', '.cr2', '.nef', '.arw', '.dng',
]);

export interface ImportOutcome {
  status: 'imported' | 'duplicate' | 'failed';
  photo?: Photo;
  reason?: string;
  /** 拍摄坐标（EXIF GPS）；没有则为 null */
  gps?: { lng: number; lat: number } | null;
  /** 原图进入数据目录的方式：link = 硬链接，copy = 回退复制 */
  storage?: StorageMode;
}

function formatLocal(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

async function sha256File(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(file);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(`sha256:${hash.digest('hex')}`));
  });
}

async function decodeHeic(file: string): Promise<{ data: Buffer; width: number; height: number }> {
  const mod = (await import('heic-decode')) as unknown as {
    default?: (opts: { buffer: Buffer }) => Promise<{ width: number; height: number; data: Uint8ClampedArray }>;
  } & ((opts: { buffer: Buffer }) => Promise<{ width: number; height: number; data: Uint8ClampedArray }>);
  const decode = mod.default ?? mod;
  const buffer = await readFile(file);
  const image = await decode({ buffer });
  return { data: Buffer.from(image.data), width: image.width, height: image.height };
}

async function renderThumbs(file: string, outDir: string, relPrefix: string): Promise<{
  thumbs: Photo['thumbs'];
  width: number;
  height: number;
  accentColor: string;
}> {
  const source = await readFile(file);
  let pipeline: Sharp;
  let width = 0;
  let height = 0;

  try {
    const meta = await sharp(source, { failOn: 'none' }).metadata();
    if (!meta.width || !meta.height) throw new Error('无法读取图片尺寸');
    const swap = meta.orientation !== undefined && [5, 6, 7, 8].includes(meta.orientation);
    width = swap ? meta.height : meta.width;
    height = swap ? meta.width : meta.height;
    pipeline = sharp(source, { failOn: 'none' }).rotate();
  } catch (err) {
    const decoded = await decodeHeic(file);
    width = decoded.width;
    height = decoded.height;
    pipeline = sharp(decoded.data, {
      raw: { width: decoded.width, height: decoded.height, channels: 4 },
    });
  }

  const thumbs: Photo['thumbs'] = { '240': '', '640': '', '1600': '' };
  let accentColor = '#b9b0a4';

  for (const size of THUMB_SIZES) {
    const outFile = path.join(outDir, `${relPrefix.split('/').pop()}_${size}.webp`);
    const buffer = await pipeline
      .clone()
      .resize({ width: size, height: size, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 78 })
      .toBuffer();
    await mkdir(outDir, { recursive: true });
    await writeFileFs(outFile, buffer);
    thumbs[String(size) as '240' | '640' | '1600'] = `${relPrefix}_${size}.webp`;

    if (size === 1600) {
      const rgb = await sharp(buffer).resize(1, 1, { fit: 'cover' }).removeAlpha().raw().toBuffer();
      accentColor = `#${rgb[0].toString(16).padStart(2, '0')}${rgb[1]
        .toString(16)
        .padStart(2, '0')}${rgb[2].toString(16).padStart(2, '0')}`;
    }
  }

  return { thumbs, width, height, accentColor };
}

function normalizeGps(lng: unknown, lat: unknown): { lng: number; lat: number } | null {
  if (typeof lng !== 'number' || typeof lat !== 'number') return null;
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  if (Math.abs(lng) > 180 || Math.abs(lat) > 90) return null;
  if (lng === 0 && lat === 0) return null;
  return { lng, lat };
}

async function readExif(
  file: string,
): Promise<{ takenAt: string; source: TakenAtSource; gps: { lng: number; lat: number } | null }> {
  let gps: { lng: number; lat: number } | null = null;
  try {
    const buffer = await readFile(file);
    const exif = await exifr.parse(buffer, {
      // 必须带上 GPS 原始标签，exifr 才会顺带算出经纬度（只写 latitude 会被 pick 过滤掉）
      pick: [
        'DateTimeOriginal',
        'CreateDate',
        'GPSLatitude',
        'GPSLongitude',
        'GPSLatitudeRef',
        'GPSLongitudeRef',
      ],
    });
    gps = normalizeGps(exif?.longitude, exif?.latitude);
    const raw = exif?.DateTimeOriginal ?? exif?.CreateDate;
    if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
      return { takenAt: formatLocal(raw), source: 'exif', gps };
    }
  } catch {
    // 无 EXIF 或格式不支持
  }
  const info = await stat(file);
  return { takenAt: formatLocal(info.mtime), source: 'fileTime', gps };
}

export async function importPhotoFile(
  store: Store,
  tempPath: string,
  originalName: string,
  mimeType: string,
  size: number,
  pending: Photo[] = [],
): Promise<ImportOutcome> {
  const ext = path.extname(originalName).toLowerCase();
  if (UNSUPPORTED_EXT.has(ext)) {
    await unlink(tempPath).catch(() => undefined);
    return { status: 'failed', reason: '第一版不支持该格式（视频 / RAW / GIF）' };
  }

  const hash = await sha256File(tempPath).catch(() => '');
  if (!hash) {
    await unlink(tempPath).catch(() => undefined);
    return { status: 'failed', reason: '读取文件失败' };
  }

  const existing = store.state.photos.find((p) => p.hash === hash && !p.deletedAt)
    ?? pending.find((p) => p.hash === hash);
  if (existing) {
    await unlink(tempPath).catch(() => undefined);
    return { status: 'duplicate', photo: existing };
  }

  const id = randomUUID();
  const shardA = hash.slice(7, 9) || 'aa';
  const shardB = hash.slice(9, 11) || 'bb';
  const safeExt = ext && ext.length <= 6 ? ext : '.jpg';
  const relOriginal = `originals/${shardA}/${shardB}/${id}${safeExt}`;
  const absOriginal = store.originalAbs(relOriginal);
  const relThumbDir = `thumbs/${shardA}/${shardB}`;
  const absThumbDir = path.join(store.root, 'thumbs', shardA, shardB);

  try {
    await mkdir(path.dirname(absOriginal), { recursive: true });
    // 优先硬链接（同一分区时零额外占用），跨分区 / 不支持 / 权限不足时自动回退复制
    const transfer = await linkOrCopy(tempPath, absOriginal);
    await unlink(tempPath).catch(() => undefined);
    if (transfer.mode === 'copy') {
      console.warn(`[import] 硬链接失败（${transfer.reason}），已回退为复制：${originalName}`);
    }

    const { takenAt, source, gps } = await readExif(absOriginal);
    const rendered = await renderThumbs(absOriginal, absThumbDir, `${relThumbDir}/${id}`);

    const thumb640 = rendered.thumbs['640'];
    const photo: Photo = {
      id,
      originalName,
      originalPath: relOriginal,
      thumbPath: thumb640,
      thumbs: rendered.thumbs,
      takenAt,
      takenAtSource: source,
      importedAt: new Date().toISOString(),
      width: rendered.width,
      height: rendered.height,
      fileSize: size,
      hash,
      mimeType: mimeType || 'image/jpeg',
      accentColor: rendered.accentColor,
      storage: transfer.mode,
      deletedAt: null,
    };
    return { status: 'imported', photo, gps, storage: transfer.mode };
  } catch (err) {
    await unlink(absOriginal).catch(() => undefined);
    throw new StoreError('IMPORT_FAILED', `导入失败：${(err as Error).message}`, 500);
  }
}
