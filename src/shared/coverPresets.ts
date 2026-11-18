import type { CoverPreset } from './types.ts';

/**
 * 封面版式预设：只描述排版层级，主体画面始终使用用户自己的照片。
 * 没有照片时显示程序化占位，不伪造任何写实画面。
 */
export interface CoverPresetMeta {
  id: CoverPreset;
  label: string;
  description: string;
  /** 版式差异说明，便于测试与界面提示 */
  layout: 'masthead-top' | 'masthead-corner' | 'brand-strip' | 'tag-corner' | 'split-band';
  placeholder: string;
}

export const COVER_PRESETS: Record<CoverPreset, CoverPresetMeta> = {
  travel: {
    id: 'travel',
    label: '经典旅行地理',
    description: '顶部通栏粗衬线刊名，风光纪实主体，稳重规整的旅行地理版式',
    layout: 'brand-strip',
    placeholder: '旅行风光主体待选择',
  },
  minimal: {
    id: 'minimal',
    label: '极简文艺摄影集',
    description: '大面积留白，角落小字号书名，安静克制的文艺摄影集',
    layout: 'masthead-corner',
    placeholder: '文艺静物主体待选择',
  },
  lifestyle: {
    id: 'lifestyle',
    label: '现代生活方式',
    description: '左上大号刊名，底部通栏主题与亮点，温润干净的日常感',
    layout: 'masthead-top',
    placeholder: '生活场景主体待选择',
  },
  bw: {
    id: 'bw',
    label: '黑白人文纪实',
    description: '黑白灰调性，居中刊名与胶片颗粒，高对比的人文纪实',
    layout: 'tag-corner',
    placeholder: '人文纪实主体待选择',
  },
  academic: {
    id: 'academic',
    label: '轻学术人文',
    description: '上纹理下图版，居中衬线书名，正式而不沉闷的人文书刊',
    layout: 'split-band',
    placeholder: '人文书刊主体待选择',
  },
};

/** 五套封面版式，顺序即编辑器里的展示顺序。 */
export const COVER_PRESET_IDS: CoverPreset[] = ['travel', 'minimal', 'lifestyle', 'bw', 'academic'];

/** 旧版影集里的版式名迁移到新的五套版式，保证旧数据仍能打开。 */
const LEGACY_PRESETS: Record<string, CoverPreset> = {
  classic: 'travel',
  fashion: 'lifestyle',
  home: 'minimal',
  street: 'bw',
};

export function normalizeCoverPreset(value: unknown): CoverPreset {
  if (typeof value !== 'string') return 'travel';
  if (value in COVER_PRESETS) return value as CoverPreset;
  return LEGACY_PRESETS[value] ?? 'travel';
}

export interface CoverTexts {
  monogram: string;
  masthead: string;
  kicker: string;
  title: string;
  columns: string[];
  credit: string;
}

/** 版式里的文字层级：刊名、主标题、栏目说明、署名。 */
export function coverTexts(preset: CoverPreset, title: string, photoCount = 0): CoverTexts {
  const name = title.trim() || '未命名影集';
  const count = photoCount > 0 ? `本期 ${photoCount} 张` : '影像记录';
  switch (normalizeCoverPreset(preset)) {
    case 'minimal':
      return {
        monogram: 'M',
        masthead: 'MEMORY',
        kicker: 'PHOTOGRAPHS',
        title: name,
        columns: ['影像 · 留白', count],
        credit: 'A QUIET COLLECTION',
      };
    case 'lifestyle':
      return {
        monogram: 'MH',
        masthead: 'MEMORY',
        kicker: 'LIVING & STYLE',
        title: name,
        columns: ['生活 · 家居 · 日常', count],
        credit: 'MEMORY 编辑部',
      };
    case 'bw':
      return {
        monogram: 'MB',
        masthead: 'MEMORY',
        kicker: 'BLACK & WHITE',
        title: name,
        columns: ['人文 · 纪实', count],
        credit: 'DOCUMENTARY',
      };
    case 'academic':
      return {
        monogram: 'MA',
        masthead: 'MEMORY',
        kicker: 'HUMANITIES',
        title: name,
        columns: ['人文 · 社科', count],
        credit: 'MEMORY 学术',
      };
    case 'travel':
    default:
      return {
        monogram: 'MT',
        masthead: 'MEMORY',
        kicker: 'TRAVEL & PLACES',
        title: name,
        columns: ['旅行 · 地理 · 人文', count],
        credit: 'ON THE ROAD',
      };
  }
}
