import type { ExhibitionSpace } from './types.ts';

/**
 * 展厅空间预设：结构、光影、材质基调都由代码渲染。
 * 墙面 / 地面 / 天光贴图是可选素材槽位，没导入时用素色与程序化光影占位。
 */
export interface ExhibitionSpacePreset {
  id: ExhibitionSpace;
  label: string;
  description: string;
  wall: string;
  floor: string;
  light: string;
  /** 结构差异，用于渲染不同的空间构件 */
  structure: 'flat' | 'preface' | 'skylight' | 'corner' | 'corridor';
}

export const EXHIBITION_SPACES: Record<ExhibitionSpace, ExhibitionSpacePreset> = {
  standard: {
    id: 'standard',
    label: '通用标准展厅',
    description: '哑光浅灰展墙、深灰自流平地面，轨道射灯均匀打光',
    wall: '#f2f1ee',
    floor: '#4c4b49',
    light: '#ffffff',
    structure: 'flat',
  },
  preface: {
    id: 'preface',
    label: '前言主题墙',
    description: '整面纯白前言墙，左侧双语正文，右侧竖排主题标题',
    wall: '#fbfbf9',
    floor: '#55534f',
    light: '#ffffff',
    structure: 'preface',
  },
  skylight: {
    id: 'skylight',
    label: '天窗主展厅',
    description: '开阔方正主展厅，大面积软膜天窗模拟均匀自然光',
    wall: '#efefec',
    floor: '#4a4946',
    light: '#f4f7fa',
    structure: 'skylight',
  },
  corner: {
    id: 'corner',
    label: 'L 型转角',
    description: '连续 L 型展墙，画作错落，转角处空间纵深感强',
    wall: '#f1f0ec',
    floor: '#484744',
    light: '#ffffff',
    structure: 'corner',
  },
  corridor: {
    id: 'corridor',
    label: '沉浸式长廊',
    description: '两侧连续展墙对称排布，射灯洗墙，纵深极强',
    wall: '#e9e9e6',
    floor: '#403f3d',
    light: '#f6f6f4',
    structure: 'corridor',
  },
};

export const EXHIBITION_SPACE_IDS: ExhibitionSpace[] = [
  'standard',
  'preface',
  'skylight',
  'corner',
  'corridor',
];

export interface SpaceTextures {
  wall?: string;
  floor?: string;
  sky?: string;
}

const PHOTO_ID = /^[A-Za-z0-9_-]{1,80}$/;

export function normalizeExhibitionSpace(value: unknown): ExhibitionSpace {
  return typeof value === 'string' && value in EXHIBITION_SPACES ? (value as ExhibitionSpace) : 'standard';
}

export function normalizeSpaceTextures(value: unknown): SpaceTextures {
  if (!value || typeof value !== 'object') return {};
  const raw = value as Record<string, unknown>;
  const textures: SpaceTextures = {};
  for (const slot of ['wall', 'floor', 'sky'] as const) {
    const id = raw[slot];
    if (typeof id === 'string' && PHOTO_ID.test(id)) textures[slot] = id;
  }
  return textures;
}

function textureUrl(photoId: string): string {
  return `/media/thumb/${photoId}/640`;
}

/** 空间外观的 CSS 变量；缺贴图时不输出 image 变量，交给素色/光影占位。 */
export function spaceCssVars(space: unknown, textures: unknown): Record<string, string> {
  const preset = EXHIBITION_SPACES[normalizeExhibitionSpace(space)];
  const slots = normalizeSpaceTextures(textures);
  const vars: Record<string, string> = {
    '--ex-wall-color': preset.wall,
    '--ex-floor-color': preset.floor,
    '--ex-light-color': preset.light,
  };
  if (slots.wall) vars['--ex-wall-image'] = `url("${textureUrl(slots.wall)}")`;
  if (slots.floor) vars['--ex-floor-image'] = `url("${textureUrl(slots.floor)}")`;
  if (slots.sky) vars['--ex-sky-image'] = `url("${textureUrl(slots.sky)}")`;
  return vars;
}
