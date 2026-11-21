/** 首页背景：内置渐变预设或用户导入的自定义壁纸，保存在本机偏好里。 */
export type HomeBackground =
  | { kind: 'preset'; id: string }
  | { kind: 'photo'; photoId: string };

export interface HomeBackgroundPreset {
  id: string;
  label: string;
  /** 纯色或渐变，保持克制、低饱和，与纸张卡片协调 */
  css: string;
  /** 深色背景上的文字需要换成浅色 */
  dark?: boolean;
}

export const HOME_BACKGROUND_KEY = 'memory-room.home-background';
/** 自定义壁纸的图片透明度（0–100），与背景图片分开存，切换预设后仍保留。 */
export const HOME_BACKGROUND_TRANSPARENCY_KEY = 'memory-room.home-background-transparency';
export const DEFAULT_HOME_BACKGROUND_TRANSPARENCY = 50;
/** 自定义壁纸的显示大小与平移，和透明度一样存在本机偏好里。 */
export const HOME_BACKGROUND_SCALE_KEY = 'memory-room.home-background-scale';
export const HOME_BACKGROUND_OFFSET_X_KEY = 'memory-room.home-background-offset-x';
export const HOME_BACKGROUND_OFFSET_Y_KEY = 'memory-room.home-background-offset-y';
export const DEFAULT_HOME_BACKGROUND_SCALE = 1;
export const MIN_HOME_BACKGROUND_SCALE = 1;
export const MAX_HOME_BACKGROUND_SCALE = 4;
/** 平移量以窗口宽/高的百分比表示，默认居中。 */
export const DEFAULT_HOME_BACKGROUND_OFFSET = 0;
/** 1 倍时图片刚好铺满窗口，放大后才有的可移动余量（百分比）。 */
const MAX_HOME_BACKGROUND_OFFSET = ((MAX_HOME_BACKGROUND_SCALE - 1) / 2) * 100;
/** 现行外观是纸色蒙版 0.72，用户把这一状态定为 50%。 */
const HOME_WASH_AT_DEFAULT = 0.72;

export const HOME_BACKGROUND_PRESETS: HomeBackgroundPreset[] = [
  {
    id: 'linen',
    label: '亚麻纸',
    css: 'linear-gradient(155deg, #f8f4ec 0%, #efe6d7 100%)',
  },
  {
    id: 'mist',
    label: '雾蓝',
    css: 'linear-gradient(155deg, #f0f4f6 0%, #dde6ec 100%)',
  },
  {
    id: 'sage',
    label: '灰绿',
    css: 'linear-gradient(155deg, #f1f3ed 0%, #dfe5da 100%)',
  },
  {
    id: 'clay',
    label: '暖砂',
    css: 'linear-gradient(155deg, #f7efe6 0%, #eaded0 100%)',
  },
  {
    id: 'dusk',
    label: '暮色',
    css: 'linear-gradient(155deg, #2a3138 0%, #3d4852 100%)',
    dark: true,
  },
];

export const DEFAULT_HOME_BACKGROUND: HomeBackground = { kind: 'preset', id: 'linen' };

export function homePreset(id: unknown): HomeBackgroundPreset | undefined {
  return HOME_BACKGROUND_PRESETS.find((preset) => preset.id === id);
}

/** 容错解析 localStorage 里的值；损坏或未知时回到默认亚麻纸。 */
export function parseHomeBackground(raw: string | null | undefined): HomeBackground {
  if (!raw) return DEFAULT_HOME_BACKGROUND;
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    if (value.kind === 'preset' && homePreset(value.id)) {
      return { kind: 'preset', id: value.id as string };
    }
    if (value.kind === 'photo' && typeof value.photoId === 'string' && value.photoId) {
      return { kind: 'photo', photoId: value.photoId };
    }
  } catch {
    // 旧值或手工改坏的值一律回退
  }
  return DEFAULT_HOME_BACKGROUND;
}

export function serializeHomeBackground(background: HomeBackground): string {
  return JSON.stringify(background);
}

/** 作用在首页根节点上的背景样式；照片走缩略图接口，避免每次拉原图。 */
export function homeBackgroundCss(background: HomeBackground): string {
  if (background.kind === 'photo') {
    return `url("/media/thumb/${background.photoId}/1600") center / cover no-repeat`;
  }
  return homePreset(background.id)?.css ?? homePreset('linen')!.css;
}

export function homeBackgroundIsDark(background: HomeBackground): boolean {
  return background.kind === 'preset' && Boolean(homePreset(background.id)?.dark);
}

/** 容错解析透明度：缺失或损坏时回到 50%，并夹紧在 0–100。 */
export function parseHomeBackgroundTransparency(raw: string | null | undefined): number {
  if (raw === null || raw === undefined || raw === '') {
    return DEFAULT_HOME_BACKGROUND_TRANSPARENCY;
  }
  const value = Number(raw);
  if (!Number.isFinite(value)) return DEFAULT_HOME_BACKGROUND_TRANSPARENCY;
  return Math.min(100, Math.max(0, Math.round(value)));
}

export function serializeHomeBackgroundTransparency(value: number): string {
  return String(parseHomeBackgroundTransparency(String(value)));
}

/**
 * 透明度滑杆值换算成纸色蒙版 alpha：
 * 0% 完全露出图片，50% 等于现行 0.72 蒙版，100% 图片几乎完全被纸色盖住。
 */
export function homeBackgroundWash(transparency: number): number {
  const value = parseHomeBackgroundTransparency(String(transparency));
  return Math.min(1, (HOME_WASH_AT_DEFAULT * value) / DEFAULT_HOME_BACKGROUND_TRANSPARENCY);
}

/** 容错解析壁纸大小：缺失或损坏时回到 1 倍，并夹紧在 1–4 倍（保留两位小数）。 */
export function parseHomeBackgroundScale(raw: string | null | undefined): number {
  if (raw === null || raw === undefined || raw === '') return DEFAULT_HOME_BACKGROUND_SCALE;
  const value = Number(raw);
  if (!Number.isFinite(value)) return DEFAULT_HOME_BACKGROUND_SCALE;
  const clamped = Math.min(MAX_HOME_BACKGROUND_SCALE, Math.max(MIN_HOME_BACKGROUND_SCALE, value));
  return Math.round(clamped * 100) / 100;
}

export function serializeHomeBackgroundScale(value: number): string {
  return String(parseHomeBackgroundScale(String(value)));
}

/** 平移余量：1 倍时为 0，4 倍时为 ±150%（窗口宽/高）。 */
export function homeBackgroundOffsetLimit(scale: number): number {
  return ((parseHomeBackgroundScale(String(scale)) - 1) / 2) * 100;
}

/** 容错解析平移量（窗口百分比），先按 4 倍上限夹紧，再由调用方按当前大小夹紧。 */
export function parseHomeBackgroundOffset(raw: string | null | undefined): number {
  if (raw === null || raw === undefined || raw === '') return DEFAULT_HOME_BACKGROUND_OFFSET;
  const value = Number(raw);
  if (!Number.isFinite(value)) return DEFAULT_HOME_BACKGROUND_OFFSET;
  return Math.round(Math.min(MAX_HOME_BACKGROUND_OFFSET, Math.max(-MAX_HOME_BACKGROUND_OFFSET, value)));
}

export function serializeHomeBackgroundOffset(value: number): string {
  return String(parseHomeBackgroundOffset(String(value)));
}

/** 夹紧到当前大小允许的平移范围，保证图片边缘不会进入窗口以内。 */
export function clampHomeBackgroundOffset(value: number, scale: number): number {
  const limit = homeBackgroundOffsetLimit(scale);
  const parsed = parseHomeBackgroundOffset(String(value));
  return Math.round(Math.min(limit, Math.max(-limit, parsed)));
}

/**
 * 自定义壁纸的 transform：先按倍率缩放，再按窗口百分比平移。
 * 平移量会按当前倍率夹紧，确保任何时刻图片都完全覆盖窗口、不露白边。
 */
export function homeBackgroundTransform(
  scale: number,
  offsetX: number,
  offsetY: number,
): string {
  const value = parseHomeBackgroundScale(String(scale));
  const x = clampHomeBackgroundOffset(offsetX, value);
  const y = clampHomeBackgroundOffset(offsetY, value);
  return `translate(${x}%, ${y}%) scale(${value})`;
}

/** 自定义壁纸的图片地址；预设背景返回 null。 */
export function homeBackgroundPhotoUrl(background: HomeBackground): string | null {
  return background.kind === 'photo' ? `/media/thumb/${background.photoId}/1600` : null;
}

