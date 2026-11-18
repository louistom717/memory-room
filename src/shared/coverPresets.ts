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
  layout: 'masthead-top' | 'masthead-corner' | 'brand-strip' | 'tag-corner';
  placeholder: string;
}

export const COVER_PRESETS: Record<CoverPreset, CoverPresetMeta> = {
  classic: {
    id: 'classic',
    label: '经典自由排版',
    description: '沿用现有封面，照片与文字可自由拖拽',
    layout: 'masthead-top',
    placeholder: '尚未选择封面照片',
  },
  fashion: {
    id: 'fashion',
    label: '高端时尚',
    description: '超大粗衬线刊名压叠人物大片，克制而有戏剧感',
    layout: 'masthead-top',
    placeholder: '时尚大片主体待选择',
  },
  home: {
    id: 'home',
    label: '家居建筑',
    description: '左上角字母缩写与中文刊名，空间摄影铺满画面',
    layout: 'masthead-corner',
    placeholder: '家居空间主体待选择',
  },
  travel: {
    id: 'travel',
    label: '旅行地理',
    description: '顶部品牌识别与横跨画面的白色粗衬线刊名',
    layout: 'brand-strip',
    placeholder: '旅行风光主体待选择',
  },
  street: {
    id: 'street',
    label: '先锋潮流',
    description: '小型前卫字标与错位标题，年轻、有冲击力',
    layout: 'tag-corner',
    placeholder: '潮流肖像主体待选择',
  },
};

/** 可选的四种封面设计版式（不含经典自由排版）。 */
export const COVER_PRESET_IDS: CoverPreset[] = ['fashion', 'home', 'travel', 'street'];

export function normalizeCoverPreset(value: unknown): CoverPreset {
  return typeof value === 'string' && value in COVER_PRESETS ? (value as CoverPreset) : 'classic';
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
    case 'fashion':
      return {
        monogram: 'M',
        masthead: 'MEMORY',
        kicker: 'THE FASHION ISSUE',
        title: name,
        columns: ['时尚 · 人物 · 质感', count],
        credit: 'PHOTOGRAPHY BY YOU',
      };
    case 'home':
      return {
        monogram: 'MH',
        masthead: 'MEMORY 家居',
        kicker: 'SPACES & LIVING',
        title: name,
        columns: ['家居 · 建筑 · 材质', count],
        credit: 'MEMORY 编辑部',
      };
    case 'travel':
      return {
        monogram: 'MT',
        masthead: 'MEMORY',
        kicker: 'TRAVEL & PLACES',
        title: name,
        columns: ['旅行 · 地理 · 人文', count],
        credit: 'ON THE ROAD',
      };
    case 'street':
      return {
        monogram: 'MS',
        masthead: 'MEMORY',
        kicker: 'STREET / YOUTH',
        title: name,
        columns: ['潮流 · 肖像 · 态度', count],
        credit: 'NO RULES',
      };
    default:
      return {
        monogram: 'M',
        masthead: 'MEMORY',
        kicker: '',
        title: name,
        columns: [count],
        credit: '',
      };
  }
}
