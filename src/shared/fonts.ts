/**
 * 全局字体目录：记录字体族名与回退顺序。
 * 英文侧有六款随应用打包的 OFL 字体（见 bundledFile），前台与 PDF 共用同一份本地文件；
 * 其余商业字体不打包，客户端按本机安装情况渲染，缺失时回退到相近字体，
 * 服务端导出 PDF 时从系统字体目录查找同名文件，找不到就用衬线/无衬线回退。
 */
export type FontLang = 'zh' | 'en';
export type FontFallback = 'serif' | 'sans';

export interface FontOption {
  id: string;
  label: string;
  lang: FontLang;
  /** CSS font-family 顺序，第一项是用户选择的名字 */
  stack: string[];
  fallback: FontFallback;
  /** Windows / Office 常见的字体文件名，供 PDF 导出查找；.ttc 集合不参与嵌入 */
  files: string[];
  /** 随应用打包的 OFL 字体文件（相对 public/fonts），存在时不依赖本机安装 */
  bundledFile?: string;
  /** 打包字体随附的许可文件（相对 public/fonts） */
  bundledLicense?: string;
  /** 该开源字体替代的商业字体 id */
  replaces?: string;
}

export const ZH_FONTS: FontOption[] = [
  {
    id: 'fz-shuti',
    label: '方正舒体',
    lang: 'zh',
    stack: ['方正舒体', 'FZShuTi', 'FZSTK', '楷体', 'KaiTi', 'serif'],
    fallback: 'serif',
    files: ['FZSTK.TTF', 'FZShuTi.ttf'],
  },
  {
    id: 'fangsong',
    label: '仿宋',
    lang: 'zh',
    stack: ['仿宋', 'FangSong', 'STFangsong', 'serif'],
    fallback: 'serif',
    files: ['simfang.ttf', 'FangSong.ttf'],
  },
  {
    id: 'hy-changfangsong',
    label: '汉仪长仿宋体',
    lang: 'zh',
    stack: ['汉仪长仿宋体', 'HYChangFangSong', 'HYChangFangSongJ', '仿宋', 'FangSong', 'serif'],
    fallback: 'serif',
    files: ['HYChangFangSong.ttf', 'HYChangFangSongJ.ttf'],
  },
  {
    id: 'hei',
    label: '黑体',
    lang: 'zh',
    stack: ['黑体', 'SimHei', 'STHeiti', 'sans-serif'],
    fallback: 'sans',
    files: ['simhei.ttf', 'SimHei.ttf'],
  },
  {
    id: 'st-caiyun',
    label: '华文彩云',
    lang: 'zh',
    stack: ['华文彩云', 'STCaiyun', 'STCAIYUN', 'serif'],
    fallback: 'serif',
    files: ['STCAIYUN.TTF'],
  },
  {
    id: 'st-fangsong',
    label: '华文仿宋',
    lang: 'zh',
    stack: ['华文仿宋', 'STFangsong', 'STFANGSO', '仿宋', 'FangSong', 'serif'],
    fallback: 'serif',
    files: ['STFANGSO.TTF'],
  },
  {
    id: 'st-hupo',
    label: '华文琥珀',
    lang: 'zh',
    stack: ['华文琥珀', 'STHupo', 'STHUPO', 'serif'],
    fallback: 'serif',
    files: ['STHUPO.TTF'],
  },
  {
    id: 'st-kaiti',
    label: '华文楷体',
    lang: 'zh',
    stack: ['华文楷体', 'STKaiti', 'STKAITI', '楷体', 'KaiTi', 'serif'],
    fallback: 'serif',
    files: ['STKAITI.TTF'],
  },
  {
    id: 'st-liti',
    label: '华文隶书',
    lang: 'zh',
    stack: ['华文隶书', 'STLiti', 'STLITI', '隶书', 'LiSu', 'serif'],
    fallback: 'serif',
    files: ['STLITI.TTF'],
  },
  {
    id: 'st-song',
    label: '华文宋体',
    lang: 'zh',
    stack: ['华文宋体', 'STSong', 'STSONG', '宋体', 'SimSun', 'serif'],
    fallback: 'serif',
    files: ['STSONG.TTF'],
  },
  {
    id: 'st-xihei',
    label: '华文细黑',
    lang: 'zh',
    stack: ['华文细黑', 'STXihei', 'STXIHEI', 'sans-serif'],
    fallback: 'sans',
    files: ['STXIHEI.TTF'],
  },
  {
    id: 'st-xinwei',
    label: '华文新魏',
    lang: 'zh',
    stack: ['华文新魏', 'STXinwei', 'STXINWEI', 'serif'],
    fallback: 'serif',
    files: ['STXINWEI.TTF'],
  },
  {
    id: 'st-xingkai',
    label: '华文行楷',
    lang: 'zh',
    stack: ['华文行楷', 'STXingkai', 'STXINGKA', '楷体', 'KaiTi', 'serif'],
    fallback: 'serif',
    files: ['STXINGKA.TTF'],
  },
  {
    id: 'st-zhongsong',
    label: '华文中宋',
    lang: 'zh',
    stack: ['华文中宋', 'STZhongsong', 'STZHONGS', '宋体', 'SimSun', 'serif'],
    fallback: 'serif',
    files: ['STZHONGS.TTF'],
  },
  {
    id: 'kaiti',
    label: '楷体',
    lang: 'zh',
    stack: ['楷体', 'KaiTi', 'STKaiti', 'serif'],
    fallback: 'serif',
    files: ['simkai.ttf', 'KaiTi.ttf'],
  },
  {
    id: 'lishu',
    label: '隶书',
    lang: 'zh',
    stack: ['隶书', 'LiSu', 'STLiti', 'serif'],
    fallback: 'serif',
    files: ['SIMLI.TTF'],
  },
  {
    id: 'songti',
    label: '宋体',
    lang: 'zh',
    stack: ['宋体', 'SimSun', 'STSong', 'serif'],
    fallback: 'serif',
    files: ['simsun.ttc', 'SimSun.ttf'],
  },
  {
    id: 'yahei',
    label: '微软雅黑',
    lang: 'zh',
    stack: ['微软雅黑', 'Microsoft YaHei', 'MSYH', 'sans-serif'],
    fallback: 'sans',
    files: ['msyh.ttc', 'msyh.ttf'],
  },
];

export const EN_FONTS: FontOption[] = [
  // 六款 OFL 开源字体随应用打包：文件、许可与来源清单都在 public/fonts，
  // 运行期完全离线，列表里始终可选，PDF 直接嵌入同一份文件。
  {
    id: 'inter',
    label: 'Inter',
    lang: 'en',
    stack: ['Inter', 'Helvetica Neue', 'Helvetica', 'Arial', 'sans-serif'],
    fallback: 'sans',
    files: ['Inter.ttf'],
    bundledFile: 'ofl/Inter.ttf',
    bundledLicense: 'ofl/LICENSE-Inter.txt',
    replaces: 'helvetica',
  },
  {
    id: 'jost',
    label: 'Jost',
    lang: 'en',
    stack: ['Jost', 'Century Gothic', 'Futura', 'sans-serif'],
    fallback: 'sans',
    files: ['Jost.ttf'],
    bundledFile: 'ofl/Jost.ttf',
    bundledLicense: 'ofl/LICENSE-Jost.txt',
    replaces: 'futura',
  },
  {
    id: 'eb-garamond',
    label: 'EB Garamond',
    lang: 'en',
    stack: ['EB Garamond', 'Garamond', 'Georgia', 'serif'],
    fallback: 'serif',
    files: ['EBGaramond.ttf'],
    bundledFile: 'ofl/EBGaramond.ttf',
    bundledLicense: 'ofl/LICENSE-EBGaramond.txt',
    replaces: 'garamond',
  },
  {
    id: 'libre-caslon',
    label: 'Libre Caslon Text',
    lang: 'en',
    stack: ['Libre Caslon Text', 'Adobe Caslon Pro', 'Caslon', 'Georgia', 'serif'],
    fallback: 'serif',
    files: ['LibreCaslonText.ttf'],
    bundledFile: 'ofl/LibreCaslonText.ttf',
    bundledLicense: 'ofl/LICENSE-LibreCaslonText.txt',
    replaces: 'caslon',
  },
  {
    id: 'archivo',
    label: 'Archivo',
    lang: 'en',
    stack: ['Archivo', 'Akzidenz-Grotesk', 'Helvetica Neue', 'sans-serif'],
    fallback: 'sans',
    files: ['Archivo.ttf'],
    bundledFile: 'ofl/Archivo.ttf',
    bundledLicense: 'ofl/LICENSE-Archivo.txt',
    replaces: 'akzidenz',
  },
  {
    id: 'source-sans',
    label: 'Source Sans 3',
    lang: 'en',
    stack: ['Source Sans 3', 'Frutiger', 'Gill Sans', 'sans-serif'],
    fallback: 'sans',
    files: ['SourceSans3.ttf'],
    bundledFile: 'ofl/SourceSans3.ttf',
    bundledLicense: 'ofl/LICENSE-SourceSans3.txt',
    replaces: 'frutiger',
  },
  {
    id: 'helvetica',
    label: 'Helvetica',
    lang: 'en',
    stack: ['Helvetica Neue', 'Helvetica', 'Arial', 'sans-serif'],
    fallback: 'sans',
    files: ['Helvetica.ttf', 'HelveticaNeue.ttf'],
  },
  {
    id: 'futura',
    label: 'Futura',
    lang: 'en',
    stack: ['Futura', 'Century Gothic', 'sans-serif'],
    fallback: 'sans',
    files: ['Futura.ttf', 'Futura.ttc'],
  },
  {
    id: 'garamond',
    label: 'Garamond',
    lang: 'en',
    stack: ['Garamond', 'EB Garamond', 'Georgia', 'serif'],
    fallback: 'serif',
    files: ['GARA.TTF', 'Garamond.ttf'],
  },
  {
    id: 'frutiger',
    label: 'Frutiger',
    lang: 'en',
    stack: ['Frutiger', 'Myriad Pro', 'sans-serif'],
    fallback: 'sans',
    files: ['Frutiger.ttf', 'FrutigerLTStd-Roman.otf'],
  },
  {
    id: 'bodoni',
    label: 'Bodoni',
    lang: 'en',
    stack: ['Bodoni MT', 'Didot', 'serif'],
    fallback: 'serif',
    files: ['BOD_R.TTF', 'BodoniMT.ttf'],
  },
  {
    id: 'univers',
    label: 'Univers',
    lang: 'en',
    stack: ['Univers', 'Helvetica Neue', 'sans-serif'],
    fallback: 'sans',
    files: ['Univers.ttf', 'UniversLTStd.otf'],
  },
  {
    id: 'gill-sans',
    label: 'Gill Sans',
    lang: 'en',
    stack: ['Gill Sans', 'Gill Sans MT', 'sans-serif'],
    fallback: 'sans',
    files: ['GIL_____.TTF', 'GillSans.ttf'],
  },
  {
    id: 'akzidenz',
    label: 'Akzidenz',
    lang: 'en',
    stack: ['Akzidenz-Grotesk', 'Helvetica Neue', 'sans-serif'],
    fallback: 'sans',
    files: ['AkzidenzGrotesk.ttf', 'Akzidenz-Grotesk.otf'],
  },
  {
    id: 'grotesk',
    label: 'Grotesk',
    lang: 'en',
    stack: ['Grotesk', 'Helvetica Neue', 'sans-serif'],
    fallback: 'sans',
    files: ['Grotesk.ttf', 'Grotesk.otf'],
  },
  {
    id: 'avenir',
    label: 'Avenir',
    lang: 'en',
    stack: ['Avenir', 'Avenir Next', 'sans-serif'],
    fallback: 'sans',
    files: ['Avenir.ttf', 'AvenirNext.ttf'],
  },
  {
    id: 'caslon',
    label: 'Caslon',
    lang: 'en',
    stack: ['Adobe Caslon Pro', 'Caslon', 'Georgia', 'serif'],
    fallback: 'serif',
    files: ['ACaslonPro-Regular.otf', 'Caslon.ttf'],
  },
];

export const TEXT_FONTS: FontOption[] = [...ZH_FONTS, ...EN_FONTS];

const FONT_BY_ID = new Map(TEXT_FONTS.map((font) => [font.id, font]));

export function fontOption(id: unknown): FontOption | undefined {
  return typeof id === 'string' ? FONT_BY_ID.get(id) : undefined;
}

/** 只接受内置字体 id 或 serif / sans；其他值回退到 undefined（由调用方用默认值）。 */
export function normalizeFontFamily(value: unknown): string | undefined {
  if (value === 'serif' || value === 'sans') return value;
  return fontOption(value)?.id;
}

/** 生成可直接放进 style.fontFamily 的字体栈。 */
export function fontStack(family: string | undefined, fallback: FontFallback = 'serif'): string {
  if (family === 'serif') return 'var(--serif)';
  if (family === 'sans') return 'var(--sans)';
  const option = fontOption(family);
  if (!option) return fallback === 'sans' ? 'var(--sans)' : 'var(--serif)';
  return option.stack.map((name) => (name.includes(' ') ? `"${name}"` : name)).join(', ');
}

/** PDF 找不到本机字体文件时的回退方向。 */
export function fontFallback(family: unknown): FontFallback {
  if (family === 'sans') return 'sans';
  return fontOption(family)?.fallback ?? 'serif';
}

export function fontLabel(family: unknown): string {
  if (family === 'serif') return '衬线';
  if (family === 'sans') return '无衬线';
  return fontOption(family)?.label ?? '衬线';
}

/**
 * 用 canvas 实测本机是否装了这个字体：同一段文字，指定字体与通用字体的宽度
 * 完全一致时说明落到了回退字体，即本机未安装。传入 measure 便于测试。
 * 随应用打包的字体始终可用，不依赖本机安装。
 */
export function isFontInstalled(
  family: string,
  measure: (font: string, text: string) => number,
  probe = 'mmmmmmmmmmlli 天地玄黄 0123456789',
): boolean {
  const option = fontOption(family);
  if (!option) return false;
  if (option.bundledFile) return true;
  for (const generic of ['monospace', 'serif', 'sans-serif']) {
    const base = measure(generic, probe);
    const withFamily = measure(`"${option.stack[0]}", ${generic}`, probe);
    if (Math.abs(base - withFamily) > 0.5) return true;
  }
  return false;
}

/** 打包字体文件（相对 public/fonts）；不是打包字体时返回 undefined。 */
export function bundledFontFile(family: unknown): string | undefined {
  return fontOption(family)?.bundledFile;
}

export interface FontPickerItem {
  id: string;
  label: string;
  disabled: boolean;
}

/**
 * 字体下拉的一行：打包字体常亮可选并标「内置」；
 * 商业字体只有在系统已安装时才可选，未安装的标注并禁用。
 */
export function fontPickerItems(
  fonts: FontOption[],
  installed: ReadonlySet<string>,
): FontPickerItem[] {
  return fonts.map((font) => {
    if (font.bundledFile) {
      return { id: font.id, label: `${font.label}（内置）`, disabled: false };
    }
    const has = installed.has(font.id);
    return {
      id: font.id,
      label: has ? font.label : `${font.label}（本机未安装）`,
      disabled: !has,
    };
  });
}
