import type {
  Album,
  AlbumFontRun,
  AlbumLayoutElement,
  AlbumLayoutPage,
  AlbumPageRatio,
  AlbumPageTemplate,
  AlbumStyle,
  AlbumTypography,
  BodyPosition,
  BodySize,
  CoverPreset,
  Note,
  Photo,
  TextDirection,
  TextOrientation,
  TextVerticalAlign,
  WallTextGradient,
} from './types.ts';
import { defaultCoverBlocks } from './coverLayout.ts';
import { normalizePageTemplate, templatePhotoBoxes } from './albumTemplates.ts';
import { normalizeFontFamily } from './fonts.ts';
import { normalizeWallGradient } from './wall.ts';

export interface AlbumBlock {
  photoId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  noteText?: string;
}

export interface AlbumTextBlock {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  role: 'title' | 'body';
  color?: string;
  fontSize?: number;
  fontFamily?: string;
  /** 整块文字加粗 */
  bold?: boolean;
  /** 块内分段字体覆盖 */
  fontRuns?: AlbumFontRun[];
  /** 文字渐变；缺省时按 color 纯色渲染 */
  colorGradient?: WallTextGradient;
}

const COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

/** 文字字号范围：页面宽度的 0.8%–20%，避免 0 号字或撑破页面。 */
export const TEXT_FONT_SIZE_MIN = 0.8;
export const TEXT_FONT_SIZE_MAX = 20;
export const DEFAULT_TITLE_FONT_SIZE = 6;
export const DEFAULT_BODY_FONT_SIZE = 2.6;

/** 「文字内容」输入框的默认高度与可拖拽范围（px）。 */
export const TEXT_BOX_DEFAULT_HEIGHT = 96;
export const TEXT_BOX_MIN_HEIGHT = 60;
export const TEXT_BOX_MAX_HEIGHT = 360;

/** 拖拽左下角时按起始高度与位移算新高度，越界时夹回可读区间。 */
export function clampTextBoxHeight(startHeight: number, deltaY: number): number {
  const start = Number.isFinite(startHeight) ? startHeight : TEXT_BOX_DEFAULT_HEIGHT;
  const delta = Number.isFinite(deltaY) ? deltaY : 0;
  return Math.round(Math.max(TEXT_BOX_MIN_HEIGHT, Math.min(TEXT_BOX_MAX_HEIGHT, start + delta)));
}

/** 只接受 #rrggbb，避免把奇怪的字符串写进样式和 PDF。 */
export function normalizeTextColor(value: unknown): string | undefined {
  return typeof value === 'string' && COLOR_PATTERN.test(value) ? value : undefined;
}

/** 字号以页面宽度百分比保存，非法值视为未设置。 */
export function normalizeTextFontSize(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return Math.round(Math.min(TEXT_FONT_SIZE_MAX, Math.max(TEXT_FONT_SIZE_MIN, n)) * 100) / 100;
}

export function normalizeTextFontFamily(value: unknown): string | undefined {
  return normalizeFontFamily(value);
}

/**
 * 归一化块内分段样式：裁掉越界区间、丢弃没有任何有效属性的段、按起点排序并消除重叠。
 * 每段可以只带字体、只带加粗，或两者都有；都没有时视为无效段。
 * 没有任何有效区间时返回 undefined，旧数据（无 fontRuns）保持原样。
 */
export function normalizeFontRuns(input: unknown, textLength: number): AlbumFontRun[] | undefined {
  if (!Array.isArray(input)) return undefined;
  const runs: AlbumFontRun[] = [];
  for (const entry of input) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const fontFamily = normalizeTextFontFamily(item.fontFamily);
    const bold = typeof item.bold === 'boolean' ? item.bold : undefined;
    if (!fontFamily && bold === undefined) continue;
    const start = Math.max(0, Math.min(textLength, Math.floor(Number(item.start))));
    const end = Math.max(0, Math.min(textLength, Math.floor(Number(item.end))));
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    runs.push({ start, end, ...(fontFamily ? { fontFamily } : {}), ...(bold === undefined ? {} : { bold }) });
  }
  if (runs.length === 0) return undefined;
  runs.sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: AlbumFontRun[] = [];
  let cursor = 0;
  for (const run of runs) {
    const start = Math.max(run.start, cursor);
    if (run.end <= start) continue;
    merged.push({ ...run, start });
    cursor = run.end;
  }
  return merged.length > 0 ? merged : undefined;
}

/** 把分段切成互不重叠的小段，并对 [from, to) 叠加属性；未覆盖的属性沿用原段。 */
function paintRunRange(
  runs: AlbumFontRun[] | undefined,
  textLength: number,
  from: number,
  to: number,
  patch: { fontFamily?: string; bold?: boolean },
): AlbumFontRun[] {
  const cuts = new Set<number>([0, textLength, from, to]);
  for (const run of runs ?? []) {
    cuts.add(Math.max(0, Math.min(textLength, run.start)));
    cuts.add(Math.max(0, Math.min(textLength, run.end)));
  }
  const points = [...cuts].sort((a, b) => a - b);
  const next: AlbumFontRun[] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const start = points[i];
    const end = points[i + 1];
    if (end <= start) continue;
    const covering = (runs ?? []).find((run) => run.start <= start && run.end >= end);
    const attrs: { fontFamily?: string; bold?: boolean } = {
      ...(covering?.fontFamily ? { fontFamily: covering.fontFamily } : {}),
      ...(covering?.bold === undefined ? {} : { bold: covering.bold }),
    };
    if (start >= from && end <= to) {
      if (patch.fontFamily !== undefined) attrs.fontFamily = patch.fontFamily;
      if (patch.bold !== undefined) attrs.bold = patch.bold;
    }
    if (!attrs.fontFamily && attrs.bold === undefined) continue;
    next.push({ start, end, ...attrs });
  }
  return next;
}

/** 把 [start, end) 区间设为指定字体，保留区间外的既有分段与其他段属性。 */
export function applyFontToRange(
  text: string,
  runs: AlbumFontRun[] | undefined,
  start: number,
  end: number,
  fontFamily: string,
): AlbumFontRun[] | undefined {
  const family = normalizeTextFontFamily(fontFamily);
  const from = Math.max(0, Math.min(text.length, Math.floor(start)));
  const to = Math.max(0, Math.min(text.length, Math.floor(end)));
  if (!family || to <= from) return normalizeFontRuns(runs, text.length);
  return normalizeFontRuns(paintRunRange(runs, text.length, from, to, { fontFamily: family }), text.length);
}

/** 把 [start, end) 区间设为指定字重，保留区间外的既有分段与其他段属性。 */
export function applyBoldToRange(
  text: string,
  runs: AlbumFontRun[] | undefined,
  start: number,
  end: number,
  bold: boolean,
): AlbumFontRun[] | undefined {
  const from = Math.max(0, Math.min(text.length, Math.floor(start)));
  const to = Math.max(0, Math.min(text.length, Math.floor(end)));
  if (to <= from) return normalizeFontRuns(runs, text.length);
  return normalizeFontRuns(paintRunRange(runs, text.length, from, to, { bold }), text.length);
}

/** 某个字符位置的实际字重：分段覆盖优先，否则跟随块级 bold。 */
export function boldAt(text: string, runs: AlbumFontRun[] | undefined, index: number, blockBold = false): boolean {
  const at = Math.max(0, Math.min(text.length - 1, Math.floor(index)));
  const segment = textSegments(text, runs).find((item) => at >= item.start && at < item.end);
  return segment?.bold ?? blockBold;
}

/**
 * 文本被编辑后把原有分段映射到新文本：编辑区之前保持不动、之后整体平移，
 * 与编辑区相交的分段直接丢弃，避免落到错误的字上。
 */
export function retargetFontRuns(
  oldText: string,
  newText: string,
  runs: AlbumFontRun[] | undefined,
): AlbumFontRun[] | undefined {
  if (!runs || runs.length === 0) return undefined;
  const oldLength = oldText.length;
  const newLength = newText.length;
  let prefix = 0;
  while (prefix < oldLength && prefix < newLength && oldText[prefix] === newText[prefix]) prefix += 1;
  let suffix = 0;
  while (
    suffix < oldLength - prefix
    && suffix < newLength - prefix
    && oldText[oldLength - 1 - suffix] === newText[newLength - 1 - suffix]
  ) {
    suffix += 1;
  }
  const delta = newLength - oldLength;
  const next: AlbumFontRun[] = [];
  for (const run of runs) {
    if (run.end <= prefix) next.push({ ...run });
    else if (run.start >= oldLength - suffix) {
      next.push({ ...run, start: run.start + delta, end: run.end + delta });
    }
  }
  return normalizeFontRuns(next, newLength);
}

/** 按分段把文本切成连续的片段，未覆盖的字沿用 baseFamily（返回 undefined 表示跟随块字体）。 */
export interface TextSegment {
  start: number;
  end: number;
  text: string;
  fontFamily?: string;
  /** 该段的字重覆盖；undefined 表示跟随块级 bold */
  bold?: boolean;
}

export function textSegments(text: string, runs?: AlbumFontRun[] | null): TextSegment[] {
  if (!runs || runs.length === 0) return [{ start: 0, end: text.length, text }];
  const segments: TextSegment[] = [];
  let cursor = 0;
  for (const run of runs) {
    const start = Math.max(cursor, Math.min(text.length, run.start));
    const end = Math.min(text.length, run.end);
    if (end <= start) continue;
    if (start > cursor) segments.push({ start: cursor, end: start, text: text.slice(cursor, start) });
    segments.push({
      start,
      end,
      text: text.slice(start, end),
      ...(run.fontFamily ? { fontFamily: run.fontFamily } : {}),
      ...(run.bold === undefined ? {} : { bold: run.bold }),
    });
    cursor = end;
  }
  if (cursor < text.length) {
    segments.push({ start: cursor, end: text.length, text: text.slice(cursor) });
  }
  return segments;
}

/** 去掉文本首尾空白，并把分段区间一起平移、裁剪到新文本上。 */
export function trimTextWithRuns(
  text: string,
  runs?: AlbumFontRun[] | null,
): { text: string; fontRuns?: AlbumFontRun[] } {
  const trimmed = text.trim();
  if (!trimmed) return { text: '' };
  const offset = text.indexOf(trimmed);
  const shifted = (runs ?? [])
    .map((run) => ({ ...run, start: run.start - offset, end: run.end - offset }))
    .filter((run) => run.end > 0 && run.start < trimmed.length)
    .map((run) => ({
      ...run,
      start: Math.max(0, run.start),
      end: Math.min(trimmed.length, run.end),
    }));
  return { text: trimmed, fontRuns: normalizeFontRuns(shifted, trimmed.length) };
}

export interface TextFlow {
  direction: TextDirection;
  orientation: TextOrientation;
  verticalAlign: TextVerticalAlign;
}

export function normalizeTextDirection(value: unknown): TextDirection {
  return value === 'rtl' ? 'rtl' : 'ltr';
}

export function normalizeTextOrientation(value: unknown): TextOrientation {
  return value === 'vertical' ? 'vertical' : 'horizontal';
}

export function normalizeTextVerticalAlign(value: unknown): TextVerticalAlign {
  return value === 'bottom' ? 'bottom' : 'top';
}

/** 文字排列：写作方向（从左到右 / 从右到左）、行/列（横排 / 竖排）与上/下对齐。 */
export function textFlow(
  typography?: Pick<AlbumTypography, 'textDirection' | 'textOrientation' | 'textVerticalAlign'> | null,
): TextFlow {
  return {
    direction: normalizeTextDirection(typography?.textDirection),
    orientation: normalizeTextOrientation(typography?.textOrientation),
    verticalAlign: normalizeTextVerticalAlign(typography?.textVerticalAlign),
  };
}

/**
 * 阅读页、排版预览与 PDF 共用的文字排列样式。
 * 横排跟随写作方向左右对齐；竖排用 vertical-rl / vertical-lr 决定列的生长方向。
 */
export function textFlowStyle(flow: TextFlow): {
  writingMode: 'horizontal-tb' | 'vertical-rl' | 'vertical-lr';
  direction: TextDirection;
  textAlign: 'left' | 'right' | 'start' | 'end';
  display?: 'flex';
  flexDirection?: 'column';
  justifyContent?: 'flex-start' | 'flex-end';
} {
  const vertical = flow.orientation === 'vertical';
  const rtl = flow.direction === 'rtl';
  const bottom = flow.verticalAlign === 'bottom';
  if (vertical) {
    // 竖排：line box 的 inline 轴是纵向，text-align 的 start/end 即上/下对齐。
    return {
      writingMode: rtl ? 'vertical-rl' : 'vertical-lr',
      direction: rtl ? 'rtl' : 'ltr',
      textAlign: bottom ? 'end' : 'start',
    };
  }
  return {
    writingMode: 'horizontal-tb',
    direction: rtl ? 'rtl' : 'ltr',
    textAlign: rtl ? 'right' : 'left',
    // 横排下对齐：把整段文字推到文本框底部；上对齐保持默认文档流。
    ...(bottom ? { display: 'flex' as const, flexDirection: 'column' as const, justifyContent: 'flex-end' as const } : {}),
  };
}

export function textFontSize(block: Pick<AlbumTextBlock, 'role' | 'fontSize'>): number {
  return normalizeTextFontSize(block.fontSize) ?? (block.role === 'title' ? DEFAULT_TITLE_FONT_SIZE : DEFAULT_BODY_FONT_SIZE);
}

export interface AlbumPage {
  kind: 'cover' | 'photos';
  pageNumber: number;
  title?: string;
  blocks: AlbumBlock[];
  textBlocks?: AlbumTextBlock[];
  captionY: number;
}

export interface StylePreset {
  label: string;
  description: string;
  background: string;
  ink: string;
  paper: string;
  photosPerPage: number;
}

export const STYLE_PRESETS: Record<AlbumStyle, StylePreset> = {
  editorial: {
    label: '杂志',
    description: '大图压页，图注在页脚，留白克制',
    background: '#f6f2ea',
    ink: '#22201d',
    paper: '#efe8dc',
    photosPerPage: 1,
  },
  gallery: {
    label: '画廊',
    description: '四周留白，照片像被装裱过',
    background: '#fbfbf9',
    ink: '#1d1d1b',
    paper: '#f0efeb',
    photosPerPage: 1,
  },
  diary: {
    label: '手帐',
    description: '两页拼贴，照片错落，像随身本子',
    background: '#f7f1e6',
    ink: '#3a322a',
    paper: '#efe4d2',
    photosPerPage: 2,
  },
  cinema: {
    label: '银幕',
    description: '满版黑底，字幕式图注，安静而重',
    background: '#0f0f10',
    ink: '#f2f0eb',
    paper: '#1b1b1d',
    photosPerPage: 1,
  },
};

export const PAGE_PRESETS = {
  a4: { widthMm: 210, heightMm: 297, label: '竖版 A4' },
  square: { widthMm: 210, heightMm: 210, label: '方形 210×210' },
} as const;

export type PagePreset = keyof typeof PAGE_PRESETS;

/** 画册页面比例：竖版经典、正方形、横版宽幅。 */
export const PAGE_RATIOS = {
  portrait: { label: '竖版经典', description: '210 × 297', css: '210 / 297' },
  square: { label: '正方形 1:1', description: '210 × 210', css: '1 / 1' },
  landscape: { label: '横版宽幅', description: '297 × 210', css: '297 / 210' },
} as const;

/** 页面宽高比（宽 / 高），供 PDF 按阅读器画幅计算实际纸张尺寸。 */
export const PAGE_RATIO_VALUES: Record<AlbumPageRatio, number> = {
  portrait: 210 / 297,
  square: 1,
  landscape: 297 / 210,
};

/**
 * PDF 双页跨页在书脊处留出的间隙（毫米）。
 * 只加在左右两页之间，单页画幅与内容比例保持不变；A4、方形与横版共用同一个值。
 */
export const SPINE_GAP_MM = 3;

export function normalizePageRatio(value: unknown): AlbumPageRatio {
  return typeof value === 'string' && value in PAGE_RATIOS ? (value as AlbumPageRatio) : 'portrait';
}

export function pageRatioCss(value: unknown): string {
  return PAGE_RATIOS[normalizePageRatio(value)].css;
}

const BODY_SIZE_MM: Record<BodySize, number> = { sm: 3.4, md: 4.2, lg: 5.2 };

export function bodyFontMm(size: BodySize): number {
  return BODY_SIZE_MM[size];
}

/** 图注字号同样以页面宽度百分比保存，阅读器与 PDF 共用。 */
const CAPTION_CQW: Record<BodySize, number> = { sm: 2.6, md: 3.1, lg: 3.6 };

export function captionFontCqw(size: BodySize): number {
  return CAPTION_CQW[size];
}

export function captionTop(y: number, position: BodyPosition): number {
  if (position === 'top') return 0.035;
  if (position === 'side') return y;
  return y;
}

interface PhotoNoteMap {
  get(photoId: string): string | undefined;
}

export function noteTextByPhoto(notes: Note[]): PhotoNoteMap {
  const map = new Map<string, string>();
  for (const note of notes) {
    for (const pid of note.photoIds) {
      const prev = map.get(pid);
      const text = note.text.trim();
      if (!text) continue;
      map.set(pid, prev ? `${prev}\n${text}` : text);
    }
  }
  return { get: (id: string) => map.get(id) };
}

function singleLayout(style: AlbumStyle): { x: number; y: number; w: number; h: number; captionY: number } {
  switch (style) {
    case 'editorial':
      return { x: 0.06, y: 0.05, w: 0.88, h: 0.7, captionY: 0.78 };
    case 'gallery':
      return { x: 0.13, y: 0.08, w: 0.74, h: 0.64, captionY: 0.755 };
    case 'cinema':
      return { x: 0, y: 0.04, w: 1, h: 0.72, captionY: 0.795 };
    case 'diary':
    default:
      return { x: 0.1, y: 0.12, w: 0.8, h: 0.6, captionY: 0.76 };
  }
}

export interface LayoutBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * 把照片元素框收成照片真实比例，居中且不超出原框。
 * 这样可拖动边界就是画面本身，不会因为 object-fit 留白而点不到页面边缘。
 *
 * 坐标是页面归一化值：w 相对页宽、h 相对页高，所以画面上真正的宽高比是
 * (w / h) * pageRatio。要让画面比例等于 aspect，归一化宽高比必须是
 * aspect / pageRatio；忽略 pageRatio 会在竖版 / 横版页面上把照片裁掉一截。
 */
export function fitPhotoBox(box: LayoutBox, aspect: number, pageRatio = 1): LayoutBox {
  if (!Number.isFinite(aspect) || aspect <= 0) return { ...box };
  const ratio = Number.isFinite(pageRatio) && pageRatio > 0 ? pageRatio : 1;
  const normalizedAspect = aspect / ratio;
  const w = Math.min(box.w, box.h * normalizedAspect);
  const h = w / normalizedAspect;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

/**
 * 收框时保留贴边锚点：原本贴着上/左/右/下的照片，收紧后仍贴在同一边；
 * 只有悬在页面中间的照片才居中收缩。用于渲染时统一照片块与画面边界。
 */
export function fitPhotoBoxAnchored(box: LayoutBox, aspect: number, pageRatio = 1): LayoutBox {
  const fitted = fitPhotoBox(box, aspect, pageRatio);
  const edge = 1e-6;
  if (Math.abs(box.x) < edge) fitted.x = 0;
  else if (Math.abs(box.x + box.w - 1) < edge) fitted.x = 1 - fitted.w;
  if (Math.abs(box.y) < edge) fitted.y = 0;
  else if (Math.abs(box.y + box.h - 1) < edge) fitted.y = 1 - fitted.h;
  return fitted;
}

/**
 * 以左上角为锚点等比缩放照片框：宽高比固定为照片比例，默认不超出页面，也不小于 min。
 * allowOverflow 让照片可以放大到页外（成品会在页边界处裁掉）。
 * deltaW / deltaH 为拖拽产生的宽度、高度变化量（页面归一化坐标）。
 */
export function scalePhotoBox(
  box: LayoutBox,
  aspect: number,
  deltaW: number,
  deltaH: number,
  min = 0.05,
  pageRatio = 1,
  allowOverflow = false,
): LayoutBox {
  if (!Number.isFinite(aspect) || aspect <= 0) return { ...box };
  const ratio = Number.isFinite(pageRatio) && pageRatio > 0 ? pageRatio : 1;
  const normalizedAspect = aspect / ratio;
  const byWidth = box.w + deltaW;
  const byHeight = box.w + deltaH * normalizedAspect;
  const targetW = Math.abs(deltaW) >= Math.abs(deltaH * normalizedAspect) ? byWidth : byHeight;
  const maxW = allowOverflow
    ? 3
    : Math.min(1 - box.x, (1 - box.y) * normalizedAspect);
  const w = Math.min(Math.max(targetW, min), Math.max(min, maxW));
  return { x: box.x, y: box.y, w, h: w / normalizedAspect };
}

export type ResizeCorner = 'nw' | 'ne' | 'sw' | 'se';

/**
 * 以对角为锚点等比缩放照片框：拖四个角都能改变大小，
 * 但宽高比始终等于照片原图比例；默认缩放后的框不超出页面。
 */
export function resizePhotoBoxAnchored(
  box: LayoutBox,
  aspect: number,
  corner: ResizeCorner,
  deltaW: number,
  deltaH: number,
  min = 0.05,
  pageRatio = 1,
  allowOverflow = false,
): LayoutBox {
  if (!Number.isFinite(aspect) || aspect <= 0) return { ...box };
  const ratio = Number.isFinite(pageRatio) && pageRatio > 0 ? pageRatio : 1;
  const normalizedAspect = aspect / ratio;
  const right = corner === 'ne' || corner === 'se';
  const bottom = corner === 'se' || corner === 'sw';
  const byWidth = right ? box.w + deltaW : box.w - deltaW;
  const byHeight = bottom
    ? (box.h + deltaH) * normalizedAspect
    : (box.h - deltaH) * normalizedAspect;
  const targetW = Math.abs(deltaW) >= Math.abs(deltaH * normalizedAspect) ? byWidth : byHeight;
  const maxW = right ? 1 - box.x : box.x + box.w;
  const maxH = bottom ? 1 - box.y : box.y + box.h;
  const limit = allowOverflow ? 3 : Math.min(maxW, maxH * normalizedAspect);
  const w = Math.min(Math.max(targetW, min), Math.max(min, limit));
  const h = w / normalizedAspect;
  return {
    x: right ? box.x : box.x + box.w - w,
    y: bottom ? box.y : box.y + box.h - h,
    w,
    h,
  };
}

/** 文字框自由缩放：宽高各自变化，锚定对角，不超出页面。 */
export function resizeTextBox(
  box: LayoutBox,
  corner: ResizeCorner,
  deltaW: number,
  deltaH: number,
  minW = 0.04,
  minH = 0.03,
): LayoutBox {
  const right = corner === 'ne' || corner === 'se';
  const bottom = corner === 'se' || corner === 'sw';
  const maxW = right ? 1 - box.x : box.x + box.w;
  const maxH = bottom ? 1 - box.y : box.y + box.h;
  const w = Math.min(Math.max(right ? box.w + deltaW : box.w - deltaW, minW), Math.max(minW, maxW));
  const h = Math.min(Math.max(bottom ? box.h + deltaH : box.h - deltaH, minH), Math.max(minH, maxH));
  return {
    x: right ? box.x : box.x + box.w - w,
    y: bottom ? box.y : box.y + box.h - h,
    w,
    h,
  };
}

/**
 * 夹住元素位置。默认保证整块留在页面内；
 * allowOverflow 用于照片：允许越出页边，但至少留一小截在页内，拖不丢。
 */
export function clampPosition(
  x: number,
  y: number,
  w: number,
  h: number,
  allowOverflow = false,
): { x: number; y: number } {
  const width = Math.min(Math.max(w, 0.02), allowOverflow ? 3 : 1);
  const height = Math.min(Math.max(h, 0.02), allowOverflow ? 3 : 1);
  if (allowOverflow) {
    const keepX = Math.min(0.15, width);
    const keepY = Math.min(0.15, height);
    return {
      x: Math.min(Math.max(x, -width + keepX), 1 - keepX),
      y: Math.min(Math.max(y, -height + keepY), 1 - keepY),
    };
  }
  return {
    x: Math.min(Math.max(x, 0), 1 - width),
    y: Math.min(Math.max(y, 0), 1 - height),
  };
}

/**
 * 在页面里找一块不与已有元素重叠的空位，供「往本页加照片」自动落位。
 * 按网格从左上到右下扫描，容忍贴边（接触不算重叠）；找不到返回 null。
 */
export function findFreeBox(
  obstacles: { x: number; y: number; w: number; h: number }[],
  w: number,
  h: number,
  step = 0.04,
): { x: number; y: number } | null {
  const width = Math.min(Math.max(w, 0.02), 1);
  const height = Math.min(Math.max(h, 0.02), 1);
  const eps = 1e-4;
  const xs: number[] = [];
  const ys: number[] = [];
  for (let x = 0; x <= 1 - width + eps; x += step) xs.push(Math.min(x, 1 - width));
  for (let y = 0; y <= 1 - height + eps; y += step) ys.push(Math.min(y, 1 - height));
  if (xs[xs.length - 1] < 1 - width - eps) xs.push(1 - width);
  if (ys[ys.length - 1] < 1 - height - eps) ys.push(1 - height);
  for (const y of ys) {
    for (const x of xs) {
      const free = obstacles.every(
        (o) =>
          x + width <= o.x + eps ||
          o.x + o.w <= x + eps ||
          y + height <= o.y + eps ||
          o.y + o.h <= y + eps,
      );
      if (free) return { x, y };
    }
  }
  return null;
}

/**
 * 给「往本页加照片」选一个完整落在页内的框：保持原图比例，
 * 从大到小逐档尝试，任何一档都放不下时返回 null，由调用方提示而不是叠放。
 */
export function planPhotoPlacement(
  obstacles: { x: number; y: number; w: number; h: number }[],
  aspect: number,
  pageRatio: number,
  maxWidth = 0.56,
  minWidth = 0.18,
): LayoutBox | null {
  const ratio = Number.isFinite(pageRatio) && pageRatio > 0 ? pageRatio : 1;
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  const start = Math.min(1, Math.max(minWidth, maxWidth));
  const floor = Math.min(start, Math.max(0.04, minWidth));
  for (let width = start; width >= floor - 1e-9; width *= 0.82) {
    let w = width;
    let h = (w * ratio) / safeAspect;
    // 过高的照片先压到页高的 92%，再反推宽度，保证完整展示。
    if (h > 0.92) {
      h = 0.92;
      w = (h * safeAspect) / ratio;
    }
    if (w > 1 || h > 1 || w < floor - 1e-9) continue;
    const slot = findFreeBox(obstacles, w, h);
    if (slot) return { x: slot.x, y: slot.y, w, h };
  }
  return null;
}

function toFinite(value: unknown, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** 校验并校正从接口/存储读入的自由排版，坐标一律夹在页面内。 */
export function normalizeAlbumLayout(input: unknown): AlbumLayoutPage[] | null {
  if (!Array.isArray(input)) return null;
  const pages: AlbumLayoutPage[] = [];
  input.forEach((rawPage, pageIndex) => {
    if (!rawPage || typeof rawPage !== 'object') return;
    const page = rawPage as Record<string, unknown>;
    if (!Array.isArray(page.elements)) return;
    const elements: AlbumLayoutElement[] = [];
    page.elements.forEach((rawEl, elIndex) => {
      if (!rawEl || typeof rawEl !== 'object') return;
      const el = rawEl as Record<string, unknown>;
      const kind = el.kind === 'photo' || el.kind === 'text' ? el.kind : null;
      if (!kind) return;
      if (kind === 'photo' && typeof el.photoId !== 'string') return;
      // 照片允许越出版面：边框外的部分在阅读与 PDF 中会被页边界裁掉
      const isPhoto = kind === 'photo';
      const maxSize = isPhoto ? 3 : 1;
      const w = Math.min(Math.max(toFinite(el.w, 0.5), 0.02), maxSize);
      const h = Math.min(Math.max(toFinite(el.h, 0.5), 0.02), maxSize);
      const pos = clampPosition(toFinite(el.x, 0.05), toFinite(el.y, 0.05), w, h, isPhoto);
      const element: AlbumLayoutElement = {
        id: typeof el.id === 'string' && el.id ? el.id : `page-${pageIndex + 1}-el-${elIndex + 1}`,
        kind,
        x: pos.x,
        y: pos.y,
        w,
        h,
      };
      if (kind === 'photo') {
        element.photoId = el.photoId as string;
      } else {
        element.text = typeof el.text === 'string' ? el.text : '';
        element.role = el.role === 'title' ? 'title' : 'body';
        const color = normalizeTextColor(el.color);
        if (color) element.color = color;
        const fontSize = normalizeTextFontSize(el.fontSize);
        if (fontSize !== undefined) element.fontSize = fontSize;
        const fontFamily = normalizeTextFontFamily(el.fontFamily);
        if (fontFamily) element.fontFamily = fontFamily;
        if (el.bold === true) element.bold = true;
        const fontRuns = normalizeFontRuns(el.fontRuns, element.text.length);
        if (fontRuns) element.fontRuns = fontRuns;
        const colorGradient = normalizeWallGradient(el.colorGradient);
        if (colorGradient) element.colorGradient = colorGradient;
      }
      elements.push(element);
    });
    pages.push({
      id: typeof page.id === 'string' && page.id ? page.id : `page-${pageIndex + 1}`,
      elements,
      template: normalizePageTemplate(page.template),
    });
  });
  return pages.length > 0 ? pages : null;
}

/** 按当前照片与风格生成一份可拖动的初始排版：封面含照片与标题，内页按每页张数分页。 */
export function defaultLayoutFor(params: {
  title: string;
  coverPhotoId: string | null;
  photoIds: string[];
  stylePreset: AlbumStyle;
  coverPreset?: CoverPreset;
}): AlbumLayoutPage[] {
  const pages: AlbumLayoutPage[] = [];
  const cover: AlbumLayoutElement[] = [];
  if (params.coverPhotoId) {
    cover.push({
      id: 'cover-photo',
      kind: 'photo',
      photoId: params.coverPhotoId,
      x: 0,
      y: 0,
      w: 1,
      h: 1,
    });
  }
  // 封面文字按版式铺好，全部是独立文本框，可在排版页自由增删与拖动。
  cover.push(...defaultCoverBlocks(params.coverPreset ?? 'travel', params.title));
  pages.push({ id: 'page-1', elements: cover });

  const perPage = STYLE_PRESETS[params.stylePreset].photosPerPage;
  for (let i = 0; i < params.photoIds.length; i += perPage) {
    const slice = params.photoIds.slice(i, i + perPage);
    const pageNumber = pages.length + 1;
    // 初始位置参考模板摆好，但全部按自由排版保存：之后可直接拖动缩放，不再受模板约束
    const seed: AlbumPageTemplate = slice.length >= 2 ? 'duo' : 'full';
    const boxes = templatePhotoBoxes(seed, slice.length);
    pages.push({
      id: `page-${pageNumber}`,
      template: 'free',
      elements: slice.map((photoId, idx) => ({
        id: `page-${pageNumber}-photo-${idx + 1}`,
        kind: 'photo' as const,
        photoId,
        ...boxes[idx],
      })),
    });
  }
  return pages;
}

/**
 * 把一页布局里的文字元素转成封面/阅读共用的文字块。
 * 封面预览、书架、阅读器与 PDF 都走这一份转换，位置、字号、字体、加粗与分段样式只归一化一次。
 */
export function layoutTextBlocks(elements: AlbumLayoutElement[]): AlbumTextBlock[] {
  const textBlocks: AlbumTextBlock[] = [];
  for (const el of elements) {
    if (el.kind !== 'text' || !el.text?.trim()) continue;
    const trimmed = trimTextWithRuns(el.text, el.fontRuns);
    const colorGradient = normalizeWallGradient(el.colorGradient);
    textBlocks.push({
      id: el.id,
      x: el.x,
      y: el.y,
      w: el.w,
      h: el.h,
      text: trimmed.text,
      role: el.role === 'title' ? 'title' : 'body',
      color: normalizeTextColor(el.color),
      fontSize: normalizeTextFontSize(el.fontSize),
      fontFamily: normalizeTextFontFamily(el.fontFamily),
      bold: el.bold === true,
      fontRuns: trimmed.fontRuns,
      ...(colorGradient ? { colorGradient } : {}),
    });
  }
  return textBlocks;
}

export function buildAlbumPages(params: {
  album: Pick<Album, 'title' | 'stylePreset' | 'typography' | 'photoIds' | 'coverPhotoId' | 'pageRatio'> & {
    layout?: AlbumLayoutPage[] | null;
  };
  photos: Photo[];
  notes: Note[];
  includeNotes?: boolean;
}): AlbumPage[] {
  const { album, photos, notes, includeNotes = true } = params;
  const preset = STYLE_PRESETS[album.stylePreset];
  const pageRatio = PAGE_RATIO_VALUES[normalizePageRatio(album.pageRatio)];
  const byId = new Map(photos.map((p) => [p.id, p]));
  const noteText = noteTextByPhoto(notes);
  const pages: AlbumPage[] = [];

  /**
   * 让照片块等于照片画面本身：照片四边都能贴到页边，
   * 也不会因为 object-fit 留白出现点不到的“隐形外扩边界”。
   */
  const fitBlock = (block: AlbumBlock): AlbumBlock => {
    const photo = byId.get(block.photoId);
    if (!photo || photo.width <= 0 || photo.height <= 0) return block;
    return { ...block, ...fitPhotoBoxAnchored(block, photo.width / photo.height, pageRatio) };
  };

  if (album.layout && album.layout.length > 0) {
    return album.layout.map((layoutPage, index) => {
      const blocks: AlbumBlock[] = [];
      for (const el of layoutPage.elements) {
        if (el.kind === 'photo' && el.photoId && byId.has(el.photoId)) {
          blocks.push(fitBlock({ photoId: el.photoId, x: el.x, y: el.y, w: el.w, h: el.h }));
        }
      }
      const textBlocks = layoutTextBlocks(layoutPage.elements);
      return {
        kind: index === 0 ? 'cover' : 'photos',
        pageNumber: index + 1,
        title: index === 0 ? album.title : undefined,
        blocks,
        textBlocks,
        captionY: 0.86,
      };
    });
  }

  const coverPhoto = album.coverPhotoId ? byId.get(album.coverPhotoId) : undefined;
  pages.push({
    kind: 'cover',
    pageNumber: 1,
    title: album.title,
    blocks: coverPhoto
      ? [fitBlock({ photoId: coverPhoto.id, x: 0.08, y: 0.12, w: 0.84, h: 0.66 })]
      : [],
    captionY: 0.86,
  });

  const ids = album.photoIds.filter((id) => byId.has(id));
  const perPage = preset.photosPerPage;
  let pageNumber = 2;

  for (let i = 0; i < ids.length; i += perPage) {
    const slice = ids.slice(i, i + perPage);
    let blocks: AlbumBlock[];
    let captionY: number;

    if (slice.length === 2 && album.stylePreset === 'diary') {
      blocks = [
        fitBlock({ photoId: slice[0], x: 0.06, y: 0.07, w: 0.56, h: 0.4 }),
        fitBlock({ photoId: slice[1], x: 0.34, y: 0.5, w: 0.6, h: 0.4 }),
      ];
      captionY = 0.9;
    } else if (slice.length === 1) {
      const l = singleLayout(album.stylePreset);
      blocks = [fitBlock({ photoId: slice[0], x: l.x, y: l.y, w: l.w, h: l.h })];
      captionY = l.captionY;
    } else {
      const l = singleLayout(album.stylePreset);
      blocks = slice.map((id, idx) =>
        fitBlock({
          photoId: id,
          x: idx === 0 ? l.x : l.x + 0.46,
          y: l.y,
          w: l.w / 2 - 0.01,
          h: l.h,
        }),
      );
      captionY = l.captionY;
    }

    if (includeNotes) {
      blocks = blocks.map((b) => ({ ...b, noteText: noteText.get(b.photoId) }));
    }

    pages.push({ kind: 'photos', pageNumber, blocks, captionY });
    pageNumber += 1;
  }

  return pages;
}

export function coverPhotoFor(album: Pick<Album, 'coverPhotoId' | 'photoIds'>): string | null {
  if (album.coverPhotoId) return album.coverPhotoId;
  return album.photoIds[0] ?? null;
}
