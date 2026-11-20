import { describe, expect, it } from 'vitest';
import {
  EN_FONTS,
  TEXT_FONTS,
  ZH_FONTS,
  bundledFontFamily,
  bundledFontFile,
  fontFallback,
  fontPickerItems,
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
      'Inter',
      'Jost',
      'EB Garamond',
      'Libre Caslon Text',
      'Archivo',
      'Source Sans 3',
      'Libre Bodoni',
      'Roboto',
      'Nunito Sans',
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

  it('打包字体使用独立 MR 族名，防止本机同名族抢先命中', () => {
    for (const font of EN_FONTS.filter((entry) => entry.bundledFile)) {
      const family = bundledFontFamily(font.id);
      expect(family).toMatch(/^MR[A-Za-z0-9]+$/);
      expect(fontStack(font.id).startsWith(family)).toBe(true);
    }
    // 同一份替代字体的条目仍指向同一个族名
    expect(bundledFontFamily('helvetica')).toBe(bundledFontFamily('inter'));
    expect(bundledFontFamily('univers')).toBe(bundledFontFamily('roboto'));
    // 不同替代字体的族名必须不同，否则会看起来完全一样
    const families = new Set(
      ['inter', 'jost', 'eb-garamond', 'libre-caslon', 'archivo', 'source-sans', 'libre-bodoni', 'roboto', 'nunito-sans'].map(
        (id) => bundledFontFamily(id),
      ),
    );
    expect(families.size).toBe(9);
  });

  it('英文字体缺少中文字形时回退到应用自带 Noto，而不是各走各的系统字体', () => {
    expect(fontStack('inter')).toContain('"Noto Sans SC", sans-serif');
    expect(fontStack('eb-garamond')).toContain('"Noto Serif SC", serif');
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

  it('打包字体不依赖本机安装，也不参与 canvas 探测', () => {
    let called = 0;
    const measure = () => {
      called += 1;
      return 80;
    };
    expect(isFontInstalled('inter', measure)).toBe(true);
    expect(isFontInstalled('source-sans', measure)).toBe(true);
    expect(called).toBe(0);
  });

  it('全部英文字体都带本地文件与许可，中文仍只给文件名提示', () => {
    for (const font of TEXT_FONTS) {
      expect(font.stack.length).toBeGreaterThan(1);
      expect(font.files.every((file) => /\.(ttf|otf|ttc)$/i.test(file))).toBe(true);
      if (font.bundledFile) {
        expect(font.bundledFile.endsWith('.ttf')).toBe(true);
        expect(font.bundledLicense?.endsWith('.txt')).toBe(true);
      }
    }
    expect(EN_FONTS.filter((font) => font.bundledFile).map((font) => font.id)).toEqual([
      'inter',
      'jost',
      'eb-garamond',
      'libre-caslon',
      'archivo',
      'source-sans',
      'libre-bodoni',
      'roboto',
      'nunito-sans',
      'helvetica',
      'futura',
      'garamond',
      'frutiger',
      'bodoni',
      'univers',
      'gill-sans',
      'akzidenz',
      'grotesk',
      'avenir',
      'caslon',
    ]);
    expect(ZH_FONTS.every((font) => !font.bundledFile)).toBe(true);
  });

  it('九款开源字体各自替代一款商业字体，商业条目逐一对齐到替代字体', () => {
    const opens = EN_FONTS.filter((font) => font.bundledFile && !font.aliasOf);
    expect(opens.map((font) => font.replaces)).toEqual([
      'helvetica',
      'futura',
      'garamond',
      'caslon',
      'akzidenz',
      'frutiger',
      'bodoni',
      'univers',
      'avenir',
    ]);
    for (const font of opens) {
      expect(EN_FONTS.some((entry) => entry.id === font.replaces)).toBe(true);
    }

    const aliases = EN_FONTS.filter((font) => font.aliasOf);
    expect(aliases.map((font) => font.id)).toEqual([
      'helvetica',
      'futura',
      'garamond',
      'frutiger',
      'bodoni',
      'univers',
      'gill-sans',
      'akzidenz',
      'grotesk',
      'avenir',
      'caslon',
    ]);
    for (const font of aliases) {
      const target = EN_FONTS.find((entry) => entry.id === font.aliasOf);
      expect(target?.bundledFile, `${font.id} 应指向已打包的替代字体`).toBeDefined();
      expect(font.bundledFile).toBe(target?.bundledFile);
      // 栈首就是替代字体，界面与 PDF 用同一份文件
      expect(font.stack[0]).toBe(target?.stack[0]);
    }
  });

  it('字体下拉：英文字体全部可选，商业条目标注内置替代', () => {
    const items = fontPickerItems(EN_FONTS, new Set());
    const byId = new Map(items.map((item) => [item.id, item]));

    expect(byId.get('inter')).toEqual({ id: 'inter', label: 'Inter（内置）', disabled: false });
    expect(byId.get('libre-bodoni')).toEqual({
      id: 'libre-bodoni',
      label: 'Libre Bodoni（内置）',
      disabled: false,
    });
    expect(byId.get('helvetica')).toEqual({
      id: 'helvetica',
      label: 'Helvetica（内置 Inter）',
      disabled: false,
    });
    expect(byId.get('futura')).toEqual({ id: 'futura', label: 'Futura（内置 Jost）', disabled: false });
    expect(byId.get('bodoni')).toEqual({
      id: 'bodoni',
      label: 'Bodoni（内置 Libre Bodoni）',
      disabled: false,
    });
    expect(byId.get('univers')?.label).toBe('Univers（内置 Roboto）');
    expect(byId.get('avenir')?.label).toBe('Avenir（内置 Nunito Sans）');
    expect(items.every((item) => !item.disabled)).toBe(true);
    expect(items.some((item) => item.label.includes('未安装'))).toBe(false);
  });

  it('打包字体 id 能映射到本地文件路径', () => {
    expect(bundledFontFile('inter')).toBe('ofl/Inter.ttf');
    expect(bundledFontFile('source-sans')).toBe('ofl/SourceSans3.ttf');
    expect(bundledFontFile('libre-bodoni')).toBe('ofl/LibreBodoni.ttf');
    expect(bundledFontFile('roboto')).toBe('ofl/Roboto.ttf');
    expect(bundledFontFile('nunito-sans')).toBe('ofl/NunitoSans.ttf');
    expect(bundledFontFile('helvetica')).toBe('ofl/Inter.ttf');
    expect(bundledFontFile('univers')).toBe('ofl/Roboto.ttf');
    expect(bundledFontFile('serif')).toBeUndefined();
  });
});
