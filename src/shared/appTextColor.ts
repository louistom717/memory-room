import { normalizeHexColor } from './color.ts';

/**
 * 界面文字颜色：null 表示保持现有墨色（默认外观）。
 * 只影响导航、按钮、标题、正文等界面文字；影集、便签、拍立得里单独设色的内容不受影响。
 */
export const DEFAULT_APP_TEXT_COLOR: string | null = null;
/** 现有默认正文颜色，选色盘未设置时以它作为起点。 */
export const APP_TEXT_COLOR_FALLBACK = '#24211d';

/** 容错解析已保存的文字颜色：统一为 #rrggbb，缺失或损坏时回到默认（不覆盖）。 */
export function parseAppTextColor(value: unknown): string | null {
  return normalizeHexColor(value);
}
