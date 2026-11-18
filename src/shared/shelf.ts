/**
 * 书架外观预设。
 *
 * 这里只描述“长什么样”：墙色、木质、板材厚薄、是否有柜体。
 * 书架数据、影集列表和交互完全不受影响；纹理贴图是可选素材槽位，
 * 用户没有导入时由 CSS 的素色/程序化肌理占位。
 */
export type ShelfStyle =
  | 'oak-wall'
  | 'japandi'
  | 'walnut'
  | 'white'
  | 'floating'
  | 'niche';

export interface ShelfStylePreset {
  id: ShelfStyle;
  label: string;
  description: string;
  /** 墙面底色（无贴图时使用） */
  wall: string;
  /** 木质底色（无贴图时使用） */
  wood: string;
  /** 书架板材厚度，px；悬浮、壁龛更薄 */
  boardHeight: number;
  /** 书脊阴影的浓度，0–1 */
  spineShadow: number;
}

export const SHELF_STYLES: Record<ShelfStyle, ShelfStylePreset> = {
  'oak-wall': {
    id: 'oak-wall',
    label: '通用实木整面墙',
    description: '整面实木书架填满背景，书与摆件错落，暖调居家',
    wall: '#6f5945',
    wood: '#a9825c',
    boardHeight: 20,
    spineShadow: 0.34,
  },
  japandi: {
    id: 'japandi',
    label: '日系原木',
    description: '浅橡木与米白墙面，午后柔光，干净治愈',
    wall: '#efe8db',
    wood: '#d8bd97',
    boardHeight: 18,
    spineShadow: 0.22,
  },
  walnut: {
    id: 'walnut',
    label: '复古胡桃',
    description: '做旧深胡桃木、黄铜书立与暖黄台灯，电影感暗调',
    wall: '#3b2d25',
    wood: '#5c4030',
    boardHeight: 20,
    spineShadow: 0.5,
  },
  white: {
    id: 'white',
    label: '极简纯白',
    description: '哑光白柜体，书籍按色系排布，冷调漫射光',
    wall: '#f4f4f2',
    wood: '#e5e3df',
    boardHeight: 16,
    spineShadow: 0.12,
  },
  floating: {
    id: 'floating',
    label: '悬浮壁挂',
    description: '超薄实木隔板与浅米色乳胶漆墙面，轻盈通透',
    wall: '#ece4d8',
    wood: '#c9a87d',
    boardHeight: 10,
    spineShadow: 0.18,
  },
  niche: {
    id: 'niche',
    label: '嵌入式壁龛',
    description: '书架与墙面齐平，暗藏灯带，空间一体',
    wall: '#e1dcd3',
    wood: '#b08d63',
    boardHeight: 14,
    spineShadow: 0.26,
  },
};

export const SHELF_STYLE_IDS: ShelfStyle[] = [
  'oak-wall',
  'japandi',
  'walnut',
  'white',
  'floating',
  'niche',
];

/** 可导入的纹理槽位：木纹、墙面肌理。值为照片库里的照片 id。 */
export interface ShelfTextures {
  wood?: string;
  wall?: string;
}

export interface ShelfLook {
  style: ShelfStyle;
  textures: ShelfTextures;
}

export const DEFAULT_SHELF_LOOK: ShelfLook = { style: 'oak-wall', textures: {} };

const PHOTO_ID = /^[A-Za-z0-9_-]{1,80}$/;

export function normalizeShelfStyle(value: unknown): ShelfStyle {
  return typeof value === 'string' && value in SHELF_STYLES ? (value as ShelfStyle) : DEFAULT_SHELF_LOOK.style;
}

export function normalizeShelfTextures(value: unknown): ShelfTextures {
  if (!value || typeof value !== 'object') return {};
  const raw = value as Record<string, unknown>;
  const textures: ShelfTextures = {};
  for (const slot of ['wood', 'wall'] as const) {
    const id = raw[slot];
    if (typeof id === 'string' && PHOTO_ID.test(id)) textures[slot] = id;
  }
  return textures;
}

export function normalizeShelfLook(value: unknown): ShelfLook {
  if (!value || typeof value !== 'object') return { ...DEFAULT_SHELF_LOOK, textures: {} };
  const raw = value as Record<string, unknown>;
  return {
    style: normalizeShelfStyle(raw.style),
    textures: normalizeShelfTextures(raw.textures),
  };
}

/** 纹理槽位使用照片库的 640 缩略图，不额外复制文件。 */
export function shelfTextureUrl(photoId: string): string {
  return `/media/thumb/${photoId}/640`;
}

/**
 * 生成书架外观用的 CSS 变量。
 * 没有导入纹理时不输出 image 变量，样式表会落回素色/程序化肌理。
 */
export function shelfCssVars(look: ShelfLook): Record<string, string> {
  const preset = SHELF_STYLES[normalizeShelfStyle(look.style)];
  const textures = normalizeShelfTextures(look.textures);
  const vars: Record<string, string> = {
    '--shelf-wall': preset.wall,
    '--shelf-wood': preset.wood,
    '--shelf-board-height': `${preset.boardHeight}px`,
    '--shelf-spine-shadow': String(preset.spineShadow),
  };
  if (textures.wall) vars['--shelf-wall-image'] = `url("${shelfTextureUrl(textures.wall)}")`;
  if (textures.wood) vars['--shelf-wood-image'] = `url("${shelfTextureUrl(textures.wood)}")`;
  return vars;
}

export const SHELF_STORAGE_KEY = 'memory.shelf-look';

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function loadShelfLook(storage: StorageLike | null | undefined): ShelfLook {
  if (!storage) return { ...DEFAULT_SHELF_LOOK, textures: {} };
  try {
    const raw = storage.getItem(SHELF_STORAGE_KEY);
    return raw ? normalizeShelfLook(JSON.parse(raw)) : { ...DEFAULT_SHELF_LOOK, textures: {} };
  } catch {
    return { ...DEFAULT_SHELF_LOOK, textures: {} };
  }
}

export function saveShelfLook(storage: StorageLike | null | undefined, look: ShelfLook): void {
  if (!storage) return;
  try {
    storage.setItem(SHELF_STORAGE_KEY, JSON.stringify(normalizeShelfLook(look)));
  } catch {
    // 本地存储不可用时只保留当前会话的外观，不影响书架数据
  }
}
