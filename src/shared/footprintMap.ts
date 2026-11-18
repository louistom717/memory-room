/**
 * 足迹地图的绘制参数。
 * 中国地图的省份分界线要画在雾层之上：细、半透明，朦胧可见但不抢城市点位。
 */
export const CHINA_PROVINCE_STROKE = {
  color: 'rgba(96, 92, 80, 0.46)',
  minWidth: 0.4,
  maxWidth: 1.1,
  baseWidth: 0.7,
} as const;

/** 按当前缩放换算省界线宽：放大后线不加粗，保持薄雾质感。 */
export function chinaProvinceStroke(scale: number): { color: string; lineWidth: number } {
  const safe = Number.isFinite(scale) && scale > 0 ? scale : 1;
  return {
    color: CHINA_PROVINCE_STROKE.color,
    lineWidth: Math.min(
      CHINA_PROVINCE_STROKE.maxWidth,
      Math.max(CHINA_PROVINCE_STROKE.minWidth, CHINA_PROVINCE_STROKE.baseWidth / safe),
    ),
  };
}
