import type { AlbumPaper, CoverPreset } from './types.ts';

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

/**
 * 封面预设对应的内页纸张：底色与正文墨色。
 * 内页默认沿用这里的配色，用户也可以单独覆盖。
 */
export const COVER_PAPER: Record<CoverPreset, AlbumPaper> = {
  // 山野来信：奶油纸 + 森林墨绿
  travel: { background: '#f3eee2', ink: '#2f3a2f' },
  // 蓝调时刻：冷白蓝 + 深海军蓝
  minimal: { background: '#e9eff4', ink: '#2d4a66' },
  // 旅行日记：暖米色 + 咖啡棕
  lifestyle: { background: '#f7eee0', ink: '#3b2f27' },
  // 黑白之间：中性纸白 + 近黑
  bw: { background: '#f1f0ed', ink: '#1d1d1c' },
  // 深海笔记：雾蓝灰 + 墨蓝
  academic: { background: '#e7edf2', ink: '#233246' },
};

/** 封面底色，供 PDF 封面页与无照片占位使用。 */
export const COVER_BACKGROUND: Record<CoverPreset, string> = {
  travel: '#e6dfcd',
  minimal: '#dfe9f1',
  lifestyle: '#ecdfcb',
  bw: '#1b1b1b',
  academic: '#16283a',
};

export interface CoverTintRegion {
  id: string;
  label: string;
  /** 该区域的版式默认颜色 */
  color: string;
}

/**
 * 每套封面版式里可以单独调色的区域。
 * 只有本来就存在第二块颜色的版式才列出多个区域，单色版式只有「底色」。
 */
export const COVER_TINT_REGIONS: Record<CoverPreset, CoverTintRegion[]> = {
  travel: [
    { id: 'base', label: '底色', color: COVER_BACKGROUND.travel },
    { id: 'band', label: '顶部色带', color: '#5f6b52' },
  ],
  minimal: [{ id: 'base', label: '底色', color: COVER_BACKGROUND.minimal }],
  lifestyle: [
    { id: 'base', label: '底色', color: COVER_BACKGROUND.lifestyle },
    { id: 'band', label: '顶部色带', color: '#c8703f' },
  ],
  bw: [{ id: 'base', label: '底色', color: COVER_BACKGROUND.bw }],
  academic: [
    { id: 'base', label: '底色', color: COVER_BACKGROUND.academic },
    { id: 'lower', label: '下半版', color: '#2c3444' },
  ],
};

export function coverTintRegions(preset: unknown): CoverTintRegion[] {
  return COVER_TINT_REGIONS[normalizeCoverPreset(preset)];
}

export function coverPaper(preset: unknown): AlbumPaper {
  return { ...COVER_PAPER[normalizeCoverPreset(preset)] };
}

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
