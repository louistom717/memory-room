import { describe, expect, it } from 'vitest';
import {
  EN_FONTS,
  TEXT_FONTS,
  ZH_FONTS,
  fontFallback,
  fontStack,
  isFontInstalled,
  normalizeFontFamily,
} from '../../src/shared/fonts.ts';

describe('全局字体目录', () => {
  it('中文与英文字体与需求清单一一对应', () => {
    expect(ZH_FONTS.map((font) => font.label)).toEqual([
      '方正舒体',
      '仿宋',
      '汉仪长仿宋体',
      '黑体',
      '华文彩云',
      '华文仿宋',
      '华文琥珀',
      '华文楷体',
      '华文隶书',
      '华文宋体',
      '华文细黑',
      '华文新魏',
      '华文行楷',
      '华文中宋',
      '楷体',
      '隶书',
      '宋体',
      '微软雅黑',
    ]);
    expect(EN_FONTS.map((font) => font.label)).toEqual([
      'Helvetica',
      'Futura',
      'Garamond',
      'Frutiger',
      'Bodoni',
      'Univers',
      'Gill Sans',
      'Akzidenz',
      'Grotesk',
      'Avenir',
      'Caslon',
    ]);
    expect(TEXT_FONTS).toHaveLength(ZH_FONTS.length + EN_FONTS.length);
  });

  it('只接受内置字体 id 与 serif / sans，其他输入被忽略', () => {
    expect(normalizeFontFamily('serif')).toBe('serif');
    expect(normalizeFontFamily('sans')).toBe('sans');
    expect(normalizeFontFamily('fangsong')).toBe('fangsong');
    expect(normalizeFontFamily('yahei')).toBe('yahei');
    expect(normalizeFontFamily('Comic Sans')).toBeUndefined();
    expect(normalizeFontFamily(null)).toBeUndefined();
  });

  it('字体栈带本机族名与回退方向，不会只剩一个不存在的名字', () => {
    expect(fontStack('fangsong')).toContain('仿宋');
    expect(fontStack('fangsong')).toContain('FangSong');
    expect(fontStack('fangsong').endsWith('serif')).toBe(true);
    expect(fontStack('yahei').endsWith('sans-serif')).toBe(true);
    expect(fontStack('serif')).toBe('var(--serif)');
    expect(fontStack('sans')).toBe('var(--sans)');
    expect(fontStack('missing-font', 'sans')).toBe('var(--sans)');
  });

  it('PDF 回退方向按字体气质决定', () => {
    expect(fontFallback('serif')).toBe('serif');
    expect(fontFallback('sans')).toBe('sans');
    expect(fontFallback('kaiti')).toBe('serif');
    expect(fontFallback('helvetica')).toBe('sans');
    expect(fontFallback('unknown')).toBe('serif');
  });

  it('未安装字体靠 canvas 实测识别：宽度与通用字体相同即视为缺失', () => {
    const installed = (font: string) => (font.includes('仿宋') ? 120 : 80);
    expect(isFontInstalled('fangsong', installed)).toBe(true);
    const missing = () => 80;
    expect(isFontInstalled('fangsong', missing)).toBe(false);
  });

  it('不打包字体文件：目录里只有族名与文件名提示', () => {
    for (const font of TEXT_FONTS) {
      expect(font.stack.length).toBeGreaterThan(1);
      expect(font.files.every((file) => /\.(ttf|otf|ttc)$/i.test(file))).toBe(true);
    }
  });
});
