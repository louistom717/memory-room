/** 界面文字大小（百分比）。50% 对应当前视觉字号。 */
export const DEFAULT_APP_TEXT_SCALE = 50;
export const MIN_APP_TEXT_SCALE = 25;
export const MAX_APP_TEXT_SCALE = 300;

/** 容错解析并夹紧到可调区间；缺失或损坏时回到 50%。 */
export function parseAppTextScale(value: unknown): number {
  if (value === null || value === undefined || value === '') return DEFAULT_APP_TEXT_SCALE;
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) return DEFAULT_APP_TEXT_SCALE;
  return Math.min(MAX_APP_TEXT_SCALE, Math.max(MIN_APP_TEXT_SCALE, Math.round(number)));
}

/** 百分比换算成 CSS 倍率：50% 是当前字号，即倍率 1；300% → 6 倍。 */
export function appTextScaleFactor(percent: number): number {
  return parseAppTextScale(percent) / DEFAULT_APP_TEXT_SCALE;
}
