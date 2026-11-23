import { normalizeHexColor } from './color.ts';

/**
 * 界面文字颜色：null 表示保持现有墨色（默认外观）。
 * 只影响导航、按钮、标题、正文等界面文字；影集、便签、拍立得里单独设色的内容不受影响。
 */
export const DEFAULT_APP_TEXT_COLOR: string | null = null;
/** 现有默认正文颜色，选色盘未设置时以它作为起点。 */
export const APP_TEXT_COLOR_FALLBACK = '#24211d';

export interface AppTextColorPreset {
  id: string;
  label: string;
  color: string;
}

/** 两套深色文字预设：比默认墨色更深，浅色纸上仍保持高对比。 */
export const APP_TEXT_COLOR_PRESETS: AppTextColorPreset[] = [
  { id: 'ink', label: '墨黑', color: '#171614' },
  { id: 'walnut', label: '深胡桃', color: '#33241b' },
];

/** 容错解析已保存的文字颜色：统一为 #rrggbb，缺失或损坏时回到默认（不覆盖）。 */
export function parseAppTextColor(value: unknown): string | null {
  return normalizeHexColor(value);
}

/** 相对亮度（WCAG 2.1），用于计算对比度。 */
export function relativeLuminance(color: string): number {
  const hex = normalizeHexColor(color);
  if (!hex) return 0;
  const int = Number.parseInt(hex.slice(1), 16);
  const channel = (value: number) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return (
    0.2126 * channel((int >> 16) & 255) +
    0.7152 * channel((int >> 8) & 255) +
    0.0722 * channel(int & 255)
  );
}

/** 两色对比度，范围 1–21；界面正文要求不低于 4.5。 */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
