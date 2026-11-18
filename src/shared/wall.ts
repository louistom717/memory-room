import type { Note, WallItem } from './types.ts';

/** 三套墙纸（PRD 5.4：墙纸与材质可更换，换后已贴物品位置不变） */
export const WALLPAPERS = {
  cork: { label: '软木墙', hint: '细碎木屑与暖光，像书桌前的墙' },
  linen: { label: '亚麻布', hint: '米色织物纹理，安静不抢东西' },
  dusk: { label: '暮色墙', hint: '灰蓝的傍晚，拍立得最显色' },
} as const;

export type WallpaperKey = keyof typeof WALLPAPERS;
export const WALLPAPER_KEYS = Object.keys(WALLPAPERS) as WallpaperKey[];

export const PAPER_COLORS = [
  { value: '#f3e7c9', label: '米黄' },
  { value: '#f6d8d2', label: '浅粉' },
  { value: '#dfe8dc', label: '豆绿' },
  { value: '#e2e6f0', label: '雾蓝' },
  { value: '#f0e3ef', label: '藕紫' },
];

export const WALL_MIN_SCALE = 0.4;
export const WALL_MAX_SCALE = 3;
export const WALL_MAX_TILT = 15;
export const WALL_MAX_ITEMS = 120;
export const WALL_DEFAULT_SCALE = 1;

export function normalizeWallpaper(value: unknown): WallpaperKey {
  return WALLPAPER_KEYS.includes(value as WallpaperKey) ? (value as WallpaperKey) : 'cork';
}

export function normalizePaperColor(value: unknown): string {
  return PAPER_COLORS.some((color) => color.value === value) ? (value as string) : PAPER_COLORS[0].value;
}

export function clampWallScale(value: number, fallback = WALL_DEFAULT_SCALE): number {
  const n = Number.isFinite(value) ? value : fallback;
  return Math.round(Math.min(WALL_MAX_SCALE, Math.max(WALL_MIN_SCALE, n)) * 100) / 100;
}

export function clampTilt(value: number): number {
  const n = Number.isFinite(value) ? value : 0;
  return Math.round(Math.min(WALL_MAX_TILT, Math.max(-WALL_MAX_TILT, n)) * 10) / 10;
}

export function clampWallPoint(value: number, fallback = 0.5): number {
  const n = Number.isFinite(value) ? value : fallback;
  return Math.round(Math.min(1, Math.max(0, n)) * 10000) / 10000;
}

/** 轻微的、可复现的随机倾斜：同样数量的物品得到同样的角度，便于测试与重绘稳定。 */
export function tiltForIndex(index: number): number {
  const table = [-4.5, 3.2, -2.1, 5.4, -5.8, 1.8, 4.1, -3.6, 2.6, -1.2, 5.9, -4.9];
  return table[index % table.length];
}

const WALL_SLOTS: { x: number; y: number }[] = [
  { x: 0.24, y: 0.3 },
  { x: 0.42, y: 0.24 },
  { x: 0.6, y: 0.32 },
  { x: 0.76, y: 0.26 },
  { x: 0.3, y: 0.58 },
  { x: 0.48, y: 0.52 },
  { x: 0.66, y: 0.6 },
  { x: 0.8, y: 0.52 },
  { x: 0.22, y: 0.8 },
  { x: 0.44, y: 0.78 },
  { x: 0.62, y: 0.82 },
  { x: 0.78, y: 0.76 },
];

/** 新贴的东西落在还没被占的格位；格子满了就按索引轻微错位。 */
export function nextWallPlacement(
  existing: Pick<WallItem, 'x' | 'y'>[],
  scale = WALL_DEFAULT_SCALE,
): { x: number; y: number; scale: number; rotation: number } {
  for (const slot of WALL_SLOTS) {
    const taken = existing.some((item) => Math.abs(item.x - slot.x) < 0.05 && Math.abs(item.y - slot.y) < 0.05);
    if (!taken) {
      return { x: slot.x, y: slot.y, scale, rotation: tiltForIndex(existing.length) };
    }
  }
  const index = existing.length % WALL_SLOTS.length;
  const slot = WALL_SLOTS[index];
  return {
    x: clampWallPoint(slot.x + 0.015),
    y: clampWallPoint(slot.y + 0.015),
    scale,
    rotation: tiltForIndex(existing.length),
  };
}

export function zTop(items: Pick<WallItem, 'zIndex'>[]): number {
  return items.reduce((max, item) => Math.max(max, item.zIndex), 0);
}

export function zBottom(items: Pick<WallItem, 'zIndex'>[]): number {
  return items.reduce((min, item) => Math.min(min, item.zIndex), 0);
}

/** 把新写的便签放进列表最前，并按 id 去重，保证墙上的便签立刻有内容。 */
export function upsertWallNote(notes: Note[], note: Note): Note[] {
  return [note, ...notes.filter((entry) => entry.id !== note.id)];
}

/** 便签纸色的可读墨色：深色纸用浅字，浅色纸用深字。 */
export function inkForPaper(paperColor: string): string {
  const hex = paperColor.replace('#', '');
  const int = Number.parseInt(hex, 16);
  if (!Number.isFinite(int)) return '#3a322a';
  const r = (int >> 16) & 255;
  const g = (int >> 8) & 255;
  const b = int & 255;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.55 ? '#f7f2e8' : '#3a322a';
}
