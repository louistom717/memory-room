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
