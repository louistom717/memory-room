import type { Album, AlbumSpineText, CoverPreset, TitleFont } from './types.ts';
import { albumTitle } from './albumModel.ts';

/** 书脊的五套风格：与封面风格一一对应。 */
export type SpineStyle = 'travel' | 'minimal' | 'lifestyle' | 'bw' | 'academic';

export interface SpineStylePreset {
  id: SpineStyle;
  label: string;
  /** 同一风格下的几种书脊底色，让相邻的书颜色不完全一样 */
  tones: string[];
  ink: string;
  accent: string;
  fontFamily: TitleFont;
}

export const SPINE_STYLES: Record<SpineStyle, SpineStylePreset> = {
  travel: {
    id: 'travel',
    label: '经典旅行地理',
    tones: ['#1f3550', '#2c4a63', '#8a6a2c', '#3c5364'],
    ink: '#f2e9d8',
    accent: '#d8b464',
    fontFamily: 'serif',
  },
  minimal: {
    id: 'minimal',
    label: '极简文艺摄影',
    tones: ['#eee9e0', '#e3ddd2', '#d9d3c8', '#f2eee6'],
    ink: '#4c4842',
    accent: '#9a8f7c',
    fontFamily: 'sans',
  },
  lifestyle: {
    id: 'lifestyle',
    label: '现代生活方式',
    tones: ['#9aa89a', '#b7a99a', '#8d9aa6', '#c0b09f'],
    ink: '#f6f2ea',
    accent: '#e6d8c2',
    fontFamily: 'sans',
  },
  bw: {
    id: 'bw',
    label: '黑白人文纪实',
    tones: ['#1a1a1a', '#2c2c2c', '#3a3a3a', '#242424'],
    ink: '#f4f4f2',
    accent: '#c9c9c4',
    fontFamily: 'serif',
  },
  academic: {
    id: 'academic',
    label: '轻学术人文',
    tones: ['#233447', '#2c3f35', '#3d2f28', '#33414f'],
    ink: '#efe6d6',
    accent: '#c8a86a',
    fontFamily: 'serif',
  },
};

export const SPINE_STYLE_IDS: SpineStyle[] = ['travel', 'minimal', 'lifestyle', 'bw', 'academic'];

/**
 * 封面五套版式与书脊五套风格一一对应。
 */
export function spineStyleForCover(preset: CoverPreset | undefined): SpineStyle {
  switch (preset) {
    case 'minimal':
      return 'minimal';
    case 'lifestyle':
      return 'lifestyle';
    case 'bw':
      return 'bw';
    case 'academic':
      return 'academic';
    case 'travel':
    default:
      return 'travel';
  }
}

export interface AlbumSpineLine {
  id: string;
  slot: AlbumSpineText['slot'];
  text: string;
  fontFamily?: TitleFont;
}

export interface AlbumSpineLook {
  style: SpineStyle;
  width: number;
  height: number;
  tone: string;
  ink: string;
  accent: string;
  fontFamily: TitleFont;
  title: string;
  lines: AlbumSpineLine[];
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * 一本书在书架上的书脊尺寸与配色。
 * 同一本影集每次渲染结果一致：厚薄由页数决定，颜色与高低由 id 决定，
 * 相邻书之间自然错落，但不会随每次刷新乱跳。
 */
export function albumSpineLook(album: Album, index = 0): AlbumSpineLook {
  const style = spineStyleForCover(album.coverPreset);
  const preset = SPINE_STYLES[style];
  const seed = hashString(`${album.id}:${style}`);
  const pages = album.layout?.length ?? Math.ceil(album.photoIds.length / 2) + 1;
  const width = clamp(17 + pages * 1.6 + (seed % 7), 22, 54);
  const height = clamp(198 + (seed % 25) + ((index % 3) - 1) * 5, 186, 236);
  const lines = (album.spineTexts ?? [])
    .filter((entry) => entry.text.trim().length > 0)
    .map((entry) => ({
      id: entry.id,
      slot: entry.slot,
      text: entry.text.trim(),
      fontFamily: entry.fontFamily,
    }));
  return {
    style,
    width: Math.round(width),
    height: Math.round(height),
    tone: preset.tones[seed % preset.tones.length],
    ink: preset.ink,
    accent: preset.accent,
    fontFamily: preset.fontFamily,
    title: albumTitle(album.title),
    lines,
  };
}

/** 悬浮意向延迟：快速划过一排书时，只让最终停留的那本抽出。 */
export const SHELF_HOVER_DELAY = 100;
/** 抽出与复位动画时长，ease-out。 */
export const SHELF_PULL_DURATION = 200;
/** 单击开书转场总时长：抽出、放大、转俯视、翻开双页同步完成。 */
export const OPEN_BOOK_DURATION = 600;

/** 书脊的尺寸与配色通过 CSS 变量传给样式表。 */
export function spineCssVars(look: AlbumSpineLook): Record<string, string> {
  return {
    '--spine-width': `${look.width}px`,
    '--spine-height': `${look.height}px`,
    '--spine-bg': look.tone,
    '--spine-ink': look.ink,
    '--spine-accent': look.accent,
    '--spine-font': look.fontFamily === 'serif' ? 'var(--serif)' : 'var(--sans)',
    '--spine-pull': `${look.width / 2}px`,
  };
}
