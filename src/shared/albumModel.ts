import type {
  Album,
  AlbumLayoutPage,
  AlbumPaper,
  AlbumSpineText,
  AlbumStyle,
  AlbumTypography,
  AlbumPageRatio,
  SpineTextSlot,
  TitleFont,
} from './types.ts';
import {
  normalizeAlbumLayout,
  normalizePageRatio,
  normalizeTextFontFamily,
} from './albumLayout.ts';
import { normalizeCoverPreset, coverPaper, coverTintRegions, COVER_BACKGROUND } from './coverPresets.ts';
import { defaultCoverBlocks } from './coverLayout.ts';
import { nowIso } from './dates.ts';

export const ALBUM_STYLE_IDS: AlbumStyle[] = ['editorial', 'gallery', 'diary', 'cinema'];
export const ALBUM_TITLE_FONTS: TitleFont[] = ['serif', 'sans'];
export const SPINE_TEXT_SLOTS: SpineTextSlot[] = ['author', 'issue', 'publisher', 'custom'];
export const SPINE_MAX_TEXTS = 8;
const SPINE_TEXT_MAX_LENGTH = 60;

export const DEFAULT_ALBUM_TYPOGRAPHY: AlbumTypography = {
  titleFont: 'serif',
  bodyPosition: 'bottom',
  bodySize: 'md',
  textDirection: 'ltr',
  textOrientation: 'horizontal',
  textVerticalAlign: 'top',
};

/** 书名是影集唯一的正式命名；为空时用统一的临时名。 */
export function albumTitle(title: unknown): string {
  return typeof title === 'string' && title.trim() ? title.trim() : '未命名影集';
}

export function normalizeAlbumTypography(input: unknown): AlbumTypography {
  const value = (input ?? {}) as Record<string, unknown>;
  return {
    titleFont: ALBUM_TITLE_FONTS.includes(value.titleFont as TitleFont)
      ? (value.titleFont as TitleFont)
      : DEFAULT_ALBUM_TYPOGRAPHY.titleFont,
    bodyPosition:
      value.bodyPosition === 'top' || value.bodyPosition === 'side' || value.bodyPosition === 'bottom'
        ? value.bodyPosition
        : DEFAULT_ALBUM_TYPOGRAPHY.bodyPosition,
    bodySize:
      value.bodySize === 'sm' || value.bodySize === 'md' || value.bodySize === 'lg'
        ? value.bodySize
        : DEFAULT_ALBUM_TYPOGRAPHY.bodySize,
    textDirection: value.textDirection === 'rtl' ? 'rtl' : 'ltr',
    textOrientation: value.textOrientation === 'vertical' ? 'vertical' : 'horizontal',
    textVerticalAlign: value.textVerticalAlign === 'bottom' ? 'bottom' : 'top',
  };
}

export function normalizeAlbumStyle(value: unknown): AlbumStyle {
  return ALBUM_STYLE_IDS.includes(value as AlbumStyle) ? (value as AlbumStyle) : 'editorial';
}

export function normalizeAlbumPageRatio(value: unknown): AlbumPageRatio {
  return normalizePageRatio(value);
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/** 用户单独覆盖的内页纸张；缺省或非法时返回 null，表示跟随封面预设。 */
export function normalizeAlbumPaper(input: unknown): AlbumPaper | null {
  if (!input || typeof input !== 'object') return null;
  const value = input as Record<string, unknown>;
  if (typeof value.background !== 'string' || !HEX_COLOR.test(value.background)) return null;
  if (typeof value.ink !== 'string' || !HEX_COLOR.test(value.ink)) return null;
  return { background: value.background.toLowerCase(), ink: value.ink.toLowerCase() };
}

/** 内页最终纸张配色：优先用户覆盖，否则跟随所选封面预设。 */
export function resolveAlbumPaper(album: Pick<Album, 'paper' | 'coverPreset'>): AlbumPaper {
  return album.paper ?? coverPaper(album.coverPreset);
}

/** 封面主题色：用户选过就用自己的，否则用版式默认底色。 */
export function normalizeAlbumCoverColor(input: unknown): string | null {
  return typeof input === 'string' && HEX_COLOR.test(input) ? input.toLowerCase() : null;
}

export function resolveCoverTone(album: Pick<Album, 'coverColor' | 'coverPreset' | 'coverColors'>): string {
  return resolveCoverRegionColors(album).base;
}

/** 多区域封面调色：按区域返回最终颜色，未改动的区域沿用版式默认。 */
export function resolveCoverRegionColors(
  album: Pick<Album, 'coverColor' | 'coverPreset' | 'coverColors'>,
): Record<string, string> {
  const preset = normalizeCoverPreset(album.coverPreset);
  const regions = coverTintRegions(preset);
  const out: Record<string, string> = {};
  for (const region of regions) out[region.id] = region.color;
  const legacyBase = normalizeAlbumCoverColor(album.coverColor);
  if (legacyBase) out.base = legacyBase;
  const custom = normalizeAlbumCoverColors(album.coverColors);
  if (custom) {
    for (const region of regions) {
      const value = custom[`${preset}:${region.id}`] ?? custom[region.id];
      if (value) out[region.id] = value;
    }
  }
  return out;
}

/** 多区域调色记录：键为「版式:区域」，值必须是十六进制颜色。 */
export function normalizeAlbumCoverColors(input: unknown): Record<string, string> | null {
  if (!input || typeof input !== 'object') return null;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (!/^[a-z-]+(:[a-z-]+)?$/.test(key)) continue;
    const color = normalizeAlbumCoverColor(value);
    if (color) out[key] = color;
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** 新建影集时的书脊版面文字：作者 / 期数 / 出版社三条，内容默认留空。 */
export function defaultSpineTexts(): AlbumSpineText[] {
  return [
    { id: 'spine-author', slot: 'author', text: '' },
    { id: 'spine-issue', slot: 'issue', text: '' },
    { id: 'spine-publisher', slot: 'publisher', text: '' },
  ];
}

export function normalizeSpineTexts(input: unknown): AlbumSpineText[] {
  if (!Array.isArray(input)) return defaultSpineTexts();
  const texts: AlbumSpineText[] = [];
  const used = new Set<string>();
  input.slice(0, SPINE_MAX_TEXTS).forEach((raw, index) => {
    if (!raw || typeof raw !== 'object') return;
    const item = raw as Record<string, unknown>;
    const slot = SPINE_TEXT_SLOTS.includes(item.slot as SpineTextSlot)
      ? (item.slot as SpineTextSlot)
      : 'custom';
    const text = typeof item.text === 'string' ? item.text.slice(0, SPINE_TEXT_MAX_LENGTH) : '';
    let id = typeof item.id === 'string' && item.id ? item.id : `spine-${index + 1}`;
    if (used.has(id)) id = `spine-${index + 1}-${used.size}`;
    used.add(id);
    const entry: AlbumSpineText = { id, slot, text };
    const fontFamily = normalizeTextFontFamily(item.fontFamily);
    if (fontFamily) entry.fontFamily = fontFamily;
    texts.push(entry);
  });
  return texts;
}

/**
 * 封面刊名唯一跟随书名：把封面页里的标题文字同步成 album.title。
 * 没有标题文字时补一个，保证旧影集升级后也能看到刊名。
 */
export function syncCoverTitle(layout: AlbumLayoutPage[] | null, title: string): AlbumLayoutPage[] | null {
  if (!layout || layout.length === 0) return layout;
  const [cover, ...rest] = layout;
  let found = false;
  const elements = cover.elements.map((element) => {
    if (element.kind !== 'text' || element.role !== 'title') return element;
    found = true;
    return { ...element, text: title };
  });
  if (!found) {
    elements.push({
      id: 'cover-title',
      kind: 'text',
      role: 'title',
      text: title,
      x: 0.08,
      y: 0.8,
      w: 0.84,
      h: 0.12,
    });
  }
  return [{ ...cover, elements }, ...rest];
}

/**
 * 给旧影集的封面补上所选版式的默认文字框。
 * 只覆盖「没有文字」或「只有默认标题」的封面；用户自己改过的文字原样保留。
 */
export function seedCoverTexts(
  layout: AlbumLayoutPage[] | null,
  preset: unknown,
  title: string,
): AlbumLayoutPage[] | null {
  if (!layout || layout.length === 0) return layout;
  const [cover, ...rest] = layout;
  const texts = cover.elements.filter((element) => element.kind === 'text');
  const hasCustomText = texts.some(
    (element) => !(element.id === 'cover-title' && element.role === 'title'),
  );
  if (hasCustomText) return layout;
  const photos = cover.elements.filter((element) => element.kind !== 'text');
  return [{ ...cover, elements: [...photos, ...defaultCoverBlocks(preset, title)] }, ...rest];
}

/**
 * 把旧版影集（可能缺 pageRatio / coverPreset / spineTexts，或缺少封面标题元素）
 * 迁移到当前模型。照片、排版、风格等已有数据原样保留。
 */
export function normalizeAlbumRecord(raw: Record<string, unknown>): Album {
  const title = albumTitle(raw.title);
  const coverPreset = normalizeCoverPreset(raw.coverPreset);
  const seeded = raw.coverTextsSeeded === true;
  const normalizedLayout = normalizeAlbumLayout(raw.layout);
  const layout = syncCoverTitle(
    seeded ? normalizedLayout : seedCoverTexts(normalizedLayout, coverPreset, title),
    title,
  );
  const createdAt = typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : nowIso();
  const updatedAt = typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : createdAt;
  const photoIds = Array.isArray(raw.photoIds)
    ? raw.photoIds.filter((id): id is string => typeof id === 'string')
    : [];
  const coverPhotoId =
    typeof raw.coverPhotoId === 'string'
      ? raw.coverPhotoId
      : raw.coverPhotoId === null
        ? null
        : photoIds[0] ?? null;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : 'album-unknown',
    title,
    coverPhotoId,
    photoIds,
    stylePreset: normalizeAlbumStyle(raw.stylePreset),
    typography: normalizeAlbumTypography(raw.typography),
    layout,
    pageRatio: normalizeAlbumPageRatio(raw.pageRatio),
    coverPreset,
    coverColor: normalizeAlbumCoverColor(raw.coverColor),
    coverColors: normalizeAlbumCoverColors(raw.coverColors),
    coverTextsSeeded: true,
    spineTexts: normalizeSpineTexts(raw.spineTexts),
    paper: normalizeAlbumPaper(raw.paper),
    createdAt,
    updatedAt,
    lastExportAt: typeof raw.lastExportAt === 'string' ? raw.lastExportAt : null,
  };
}
