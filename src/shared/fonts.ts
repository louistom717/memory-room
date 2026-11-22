/**
 * 全局字体目录：记录字体族名与回退顺序。
 * 英文侧全部可用：OFL 开源字体随应用打包（见 bundledFile），
 * 商业字体条目保留原名，但映射到对应的开源替代并以本地文件渲染，
 * 前台与 PDF 共用同一份文件，不依赖本机安装。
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
  /** 随应用打包的开源字体文件（相对 public/fonts），存在时不依赖本机安装 */
  bundledFile?: string;
  /** 打包字体随附的许可文件（相对 public/fonts） */
  bundledLicense?: string;
  /** 该开源字体替代的商业字体 id */
  replaces?: string;
  /** 商业字体的开源替代 id；命中时渲染与 PDF 都使用替代字体 */
  aliasOf?: string;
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
  // 九款开源字体随应用打包：文件、许可与来源清单都在 public/fonts，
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
    id: 'libre-bodoni',
    label: 'Libre Bodoni',
    lang: 'en',
    stack: ['Libre Bodoni', 'Bodoni MT', 'Didot', 'serif'],
    fallback: 'serif',
    files: ['LibreBodoni.ttf'],
    bundledFile: 'ofl/LibreBodoni.ttf',
    bundledLicense: 'ofl/LICENSE-LibreBodoni.txt',
    replaces: 'bodoni',
  },
  {
    id: 'roboto',
    label: 'Roboto',
    lang: 'en',
    stack: ['Roboto', 'Univers', 'Helvetica Neue', 'sans-serif'],
    fallback: 'sans',
    files: ['Roboto.ttf'],
    bundledFile: 'ofl/Roboto.ttf',
    bundledLicense: 'ofl/LICENSE-Roboto.txt',
    replaces: 'univers',
  },
  {
    id: 'nunito-sans',
    label: 'Nunito Sans',
    lang: 'en',
    stack: ['Nunito Sans', 'Avenir', 'Avenir Next', 'sans-serif'],
    fallback: 'sans',
    files: ['NunitoSans.ttf'],
    bundledFile: 'ofl/NunitoSans.ttf',
    bundledLicense: 'ofl/LICENSE-NunitoSans.txt',
    replaces: 'avenir',
  },
  // 以下商业字体条目保留原名，但全部映射到上面的开源替代：
  // 栈首是替代字体，界面与 PDF 都用同一份本地文件，不再依赖本机安装。
  {
    id: 'helvetica',
    label: 'Helvetica',
    lang: 'en',
    stack: ['Inter', 'Helvetica Neue', 'Helvetica', 'Arial', 'sans-serif'],
    fallback: 'sans',
    files: ['Helvetica.ttf', 'HelveticaNeue.ttf'],
    bundledFile: 'ofl/Inter.ttf',
    bundledLicense: 'ofl/LICENSE-Inter.txt',
    aliasOf: 'inter',
  },
  {
    id: 'futura',
    label: 'Futura',
    lang: 'en',
    stack: ['Jost', 'Futura', 'Century Gothic', 'sans-serif'],
    fallback: 'sans',
    files: ['Futura.ttf', 'Futura.ttc'],
    bundledFile: 'ofl/Jost.ttf',
    bundledLicense: 'ofl/LICENSE-Jost.txt',
    aliasOf: 'jost',
  },
  {
    id: 'garamond',
    label: 'Garamond',
    lang: 'en',
    stack: ['EB Garamond', 'Garamond', 'Georgia', 'serif'],
    fallback: 'serif',
    files: ['GARA.TTF', 'Garamond.ttf'],
    bundledFile: 'ofl/EBGaramond.ttf',
    bundledLicense: 'ofl/LICENSE-EBGaramond.txt',
    aliasOf: 'eb-garamond',
  },
  {
    id: 'frutiger',
    label: 'Frutiger',
    lang: 'en',
    stack: ['Source Sans 3', 'Frutiger', 'Myriad Pro', 'sans-serif'],
    fallback: 'sans',
    files: ['Frutiger.ttf', 'FrutigerLTStd-Roman.otf'],
    bundledFile: 'ofl/SourceSans3.ttf',
    bundledLicense: 'ofl/LICENSE-SourceSans3.txt',
    aliasOf: 'source-sans',
  },
  {
    id: 'bodoni',
    label: 'Bodoni',
    lang: 'en',
    stack: ['Libre Bodoni', 'Bodoni MT', 'Didot', 'serif'],
    fallback: 'serif',
    files: ['BOD_R.TTF', 'BodoniMT.ttf'],
    bundledFile: 'ofl/LibreBodoni.ttf',
    bundledLicense: 'ofl/LICENSE-LibreBodoni.txt',
    aliasOf: 'libre-bodoni',
  },
  {
    id: 'univers',
    label: 'Univers',
    lang: 'en',
    stack: ['Roboto', 'Univers', 'Helvetica Neue', 'sans-serif'],
    fallback: 'sans',
    files: ['Univers.ttf', 'UniversLTStd.otf'],
    bundledFile: 'ofl/Roboto.ttf',
    bundledLicense: 'ofl/LICENSE-Roboto.txt',
    aliasOf: 'roboto',
  },
  {
    id: 'gill-sans',
    label: 'Gill Sans',
    lang: 'en',
    stack: ['Source Sans 3', 'Gill Sans', 'Gill Sans MT', 'sans-serif'],
    fallback: 'sans',
    files: ['GIL_____.TTF', 'GillSans.ttf'],
    bundledFile: 'ofl/SourceSans3.ttf',
    bundledLicense: 'ofl/LICENSE-SourceSans3.txt',
    aliasOf: 'source-sans',
  },
  {
    id: 'akzidenz',
    label: 'Akzidenz',
    lang: 'en',
    stack: ['Archivo', 'Akzidenz-Grotesk', 'Helvetica Neue', 'sans-serif'],
    fallback: 'sans',
    files: ['AkzidenzGrotesk.ttf', 'Akzidenz-Grotesk.otf'],
    bundledFile: 'ofl/Archivo.ttf',
    bundledLicense: 'ofl/LICENSE-Archivo.txt',
    aliasOf: 'archivo',
  },
  {
    id: 'grotesk',
    label: 'Grotesk',
    lang: 'en',
    stack: ['Archivo', 'Grotesk', 'Helvetica Neue', 'sans-serif'],
    fallback: 'sans',
    files: ['Grotesk.ttf', 'Grotesk.otf'],
    bundledFile: 'ofl/Archivo.ttf',
    bundledLicense: 'ofl/LICENSE-Archivo.txt',
    aliasOf: 'archivo',
  },
  {
    id: 'avenir',
    label: 'Avenir',
    lang: 'en',
    stack: ['Nunito Sans', 'Avenir', 'Avenir Next', 'sans-serif'],
    fallback: 'sans',
    files: ['Avenir.ttf', 'AvenirNext.ttf'],
    bundledFile: 'ofl/NunitoSans.ttf',
    bundledLicense: 'ofl/LICENSE-NunitoSans.txt',
    aliasOf: 'nunito-sans',
  },
  {
    id: 'caslon',
    label: 'Caslon',
    lang: 'en',
    stack: ['Libre Caslon Text', 'Adobe Caslon Pro', 'Caslon', 'Georgia', 'serif'],
    fallback: 'serif',
    files: ['ACaslonPro-Regular.otf', 'Caslon.ttf'],
    bundledFile: 'ofl/LibreCaslonText.ttf',
    bundledLicense: 'ofl/LICENSE-LibreCaslonText.txt',
    aliasOf: 'libre-caslon',
  },
];

/**
 * 拍立得日期专用字体：只出现在日期字体选择器里，不挤占影集/便签的字体列表。
 * 新一组按参考图的价格数字风格对应到可自由分发的免费字体，全部随应用打包。
 */
export const DATE_FONTS: FontOption[] = [
  {
    id: 'date-poster',
    label: '价格粗黑',
    lang: 'en',
    stack: ['Archivo Black', 'Arial Black', 'Impact', 'sans-serif'],
    fallback: 'sans',
    files: ['ArchivoBlack-Regular.ttf'],
    bundledFile: 'ofl/ArchivoBlack-Regular.ttf',
    bundledLicense: 'ofl/LICENSE-ArchivoBlack.txt',
  },
  {
    id: 'date-geometric',
    label: '几何细体',
    lang: 'en',
    stack: ['Poppins', 'Futura', 'Century Gothic', 'sans-serif'],
    fallback: 'sans',
    files: ['Poppins-Regular.ttf'],
    bundledFile: 'ofl/Poppins-Regular.ttf',
    bundledLicense: 'ofl/LICENSE-Poppins.txt',
  },
  {
    id: 'date-condensed',
    label: '窄体科技',
    lang: 'en',
    stack: ['Barlow Condensed', 'DIN Alternate', 'Arial Narrow', 'sans-serif'],
    fallback: 'sans',
    files: ['BarlowCondensed-Regular.ttf'],
    bundledFile: 'ofl/BarlowCondensed-Regular.ttf',
    bundledLicense: 'ofl/LICENSE-BarlowCondensed.txt',
  },
  {
    id: 'date-display',
    label: '展示宽体',
    lang: 'en',
    stack: ['Righteous', 'Futura', 'Century Gothic', 'sans-serif'],
    fallback: 'sans',
    files: ['Righteous-Regular.ttf'],
    bundledFile: 'ofl/Righteous-Regular.ttf',
    bundledLicense: 'ofl/LICENSE-Righteous.txt',
  },
  {
    id: 'date-italic',
    label: '优雅斜体',
    lang: 'en',
    stack: ['Libre Baskerville Italic', 'Baskerville', 'Georgia', 'serif'],
    fallback: 'serif',
    files: ['LibreBaskerville-Italic.ttf'],
    bundledFile: 'ofl/LibreBaskerville-Italic.ttf',
    bundledLicense: 'ofl/LICENSE-LibreBaskerville.txt',
  },
  {
    id: 'date-marker',
    label: '随性手写',
    lang: 'en',
    stack: ['Permanent Marker', 'Bradley Hand', 'Comic Sans MS', 'cursive'],
    fallback: 'sans',
    files: ['PermanentMarker-Regular.ttf'],
    bundledFile: 'ofl/PermanentMarker-Regular.ttf',
    bundledLicense: 'ofl/LICENSE-PermanentMarker.txt',
  },
  // 上一版日期字体：不再出现在选择器里，但保留映射与文件，旧拍立得仍按原字体显示。
  {
    id: 'date-typewriter',
    label: '复古打字（旧）',
    lang: 'en',
    stack: ['Special Elite', 'Courier New', 'monospace'],
    fallback: 'serif',
    files: ['SpecialElite-Regular.ttf'],
    bundledFile: 'ofl/SpecialElite-Regular.ttf',
    bundledLicense: 'ofl/LICENSE-SpecialElite.txt',
  },
  {
    id: 'date-editorial',
    label: '优雅衬线（旧）',
    lang: 'en',
    stack: ['Playfair Display', 'Didot', 'Georgia', 'serif'],
    fallback: 'serif',
    files: ['PlayfairDisplay.ttf'],
    bundledFile: 'ofl/PlayfairDisplay.ttf',
    bundledLicense: 'ofl/LICENSE-PlayfairDisplay.txt',
  },
  {
    id: 'date-deco',
    label: '装饰艺术（旧）',
    lang: 'en',
    stack: ['Poiret One', 'Futura', 'Century Gothic', 'sans-serif'],
    fallback: 'sans',
    files: ['PoiretOne-Regular.ttf'],
    bundledFile: 'ofl/PoiretOne-Regular.ttf',
    bundledLicense: 'ofl/LICENSE-PoiretOne.txt',
  },
  {
    id: 'date-hand',
    label: '随性手写（旧）',
    lang: 'en',
    stack: ['Rock Salt', 'Bradley Hand', 'Comic Sans MS', 'cursive'],
    fallback: 'sans',
    files: ['RockSalt-Regular.ttf'],
    bundledFile: 'ofl/RockSalt-Regular.ttf',
    bundledLicense: 'ofl/LICENSE-RockSalt.txt',
  },
];

export const TEXT_FONTS: FontOption[] = [...ZH_FONTS, ...EN_FONTS];

const FONT_BY_ID = new Map(
  [...TEXT_FONTS, ...DATE_FONTS].map((font) => [font.id, font]),
);

export function fontOption(id: unknown): FontOption | undefined {
  return typeof id === 'string' ? FONT_BY_ID.get(id) : undefined;
}

/** 只接受内置字体 id 或 serif / sans；其他值回退到 undefined（由调用方用默认值）。 */
export function normalizeFontFamily(value: unknown): string | undefined {
  if (value === 'serif' || value === 'sans') return value;
  return fontOption(value)?.id;
}

/** 打包字体在 CSS 中的独立族名：MR + 字体名去空格，避免本机同名族抢先。 */
export function bundledFontFamily(family: string): string {
  const option = fontOption(family);
  const first = (option?.bundledFile ? option.stack[0] : undefined) ?? option?.stack[0] ?? family;
  return `MR${first.replace(/[^A-Za-z0-9]/g, '')}`;
}

/** 生成可直接放进 style.fontFamily 的字体栈；中文回退到应用自带的 Noto，避免各英文字体看起来一样。 */
export function fontStack(family: string | undefined, fallback: FontFallback = 'serif'): string {
  if (family === 'serif') return 'var(--serif)';
  if (family === 'sans') return 'var(--sans)';
  const option = fontOption(family);
  if (!option) return fallback === 'sans' ? 'var(--sans)' : 'var(--serif)';
  const names = [...option.stack];
  if (option.bundledFile) names[0] = bundledFontFamily(family ?? '');
  return names
    .map((name) => {
      if (name === 'serif') return '"Noto Serif SC", serif';
      if (name === 'sans-serif') return '"Noto Sans SC", sans-serif';
      return name.includes(' ') ? `"${name}"` : name;
    })
    .join(', ');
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
 * 商业字体的替代字体同样打包，标注「内置 替代名」并常亮；
 * 只有既未打包、系统也未安装时才会禁用。
 */
export function fontPickerItems(
  fonts: FontOption[],
  installed: ReadonlySet<string>,
): FontPickerItem[] {
  return fonts.map((font) => {
    if (font.bundledFile) {
      const alias = font.aliasOf ? fontOption(font.aliasOf) : undefined;
      return {
        id: font.id,
        label: alias ? `${font.label}（内置 ${alias.label}）` : `${font.label}（内置）`,
        disabled: false,
      };
    }
    const has = installed.has(font.id);
    return {
      id: font.id,
      label: has ? font.label : `${font.label}（本机未安装）`,
      disabled: !has,
    };
  });
}
