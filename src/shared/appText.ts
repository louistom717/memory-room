/** 界面文字倍率。1 对应当前默认视觉字号。 */
export const DEFAULT_APP_TEXT_SCALE = 1;
export const MIN_APP_TEXT_SCALE = 1;
export const MAX_APP_TEXT_SCALE = 2.5;
/** 旧版按百分比存储，50% 等于现在的 1.0。 */
const LEGACY_PERCENT_BASE = 50;

function toFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

/** 容错解析并夹紧到可调区间；缺失或损坏时回到 1.0。 */
export function parseAppTextScale(value: unknown): number {
  const number = toFiniteNumber(value);
  if (number === null) return DEFAULT_APP_TEXT_SCALE;
  const rounded = Math.round(number * 10) / 10;
  return Math.min(MAX_APP_TEXT_SCALE, Math.max(MIN_APP_TEXT_SCALE, rounded));
}

/** 读取已保存的数值：旧版百分比（25–300）平滑换算为倍率，再夹紧到 1.0–2.5。 */
export function migrateAppTextScale(value: unknown): number {
  const number = toFiniteNumber(value);
  if (number === null) return DEFAULT_APP_TEXT_SCALE;
  if (number > MAX_APP_TEXT_SCALE) return parseAppTextScale(number / LEGACY_PERCENT_BASE);
  return parseAppTextScale(number);
}

/** 界面文字倍率：1.0 是当前字号，2.5 即 2.5 倍。 */
export function appTextScaleFactor(scale: number): number {
  return migrateAppTextScale(scale);
}
