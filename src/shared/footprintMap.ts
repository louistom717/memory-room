import { geoMercator, geoNaturalEarth1, type GeoProjection } from 'd3-geo';
import type { Feature, Geometry } from 'geojson';
import { hexToRgb, normalizeHexColor, rgbToHex } from './color.ts';
import type { FootprintColors } from './types.ts';

/**
 * 世界地图以太平洋为中心：把 180° 经线放到画面正中，
 * 亚洲在左、美洲在右，不再以本初子午线（大西洋）为中心。
 */
export const WORLD_ROTATION: [number, number] = [-180, 0];

/**
 * 中国官方标准地图的主图范围：73°E–135°E、18°N–54°N。
 * 南海诸岛另用右下角小图呈现，主图不再被最南端的岛礁拉长。
 */
export const CHINA_MAIN_BOUNDS = {
  west: 73,
  east: 135,
  south: 18,
  north: 54,
} as const;

/**
 * 已点亮城市的标记色：深青绿在米灰底图上对比明显，
 * 又不会跳出纸感色调，比原来的浅棕色更醒目。
 */
export const LIT_CITY_COLOR = '#2f6f63';

/**
 * 已点亮城市的行政边界改为由「已点亮」色单独派生：
 * 填充是整个色盘里最浅的一档、描边最深的一档，都不带透明度。
 * 这样改「未点亮」色不会透过半透明填充改变已点亮区域的外观，两色完全独立。
 * 边界数据来自 geoBoundaries CHN ADM2（PDDL 1.0），见 public/geo/SOURCES.json。
 */
export function footprintLitFill(lit: string): string {
  return footprintShade(lit, 255, 0.72);
}

export function footprintLitStroke(lit: string): string {
  return footprintShade(lit, 0, 0.25);
}

/** 足迹默认配色：未点亮区域沿用原来的米灰纸色，已点亮沿用城市标记的深青绿。 */
export const DEFAULT_UNLIT_COLOR = '#e7e6e0';
export const DEFAULT_FOOTPRINT_COLORS: FootprintColors = {
  unlit: DEFAULT_UNLIT_COLOR,
  lit: LIT_CITY_COLOR,
};

/** 校验并归一化用户保存的足迹配色；任一颜色缺失或非法都返回 null，由调用方回退默认值。 */
export function normalizeFootprintColors(input: unknown): FootprintColors | null {
  if (!input || typeof input !== 'object') return null;
  const value = input as Record<string, unknown>;
  const unlit = normalizeHexColor(value.unlit);
  const lit = normalizeHexColor(value.lit);
  return unlit && lit ? { unlit, lit } : null;
}

export function resolveFootprintColors(input: unknown): FootprintColors {
  return normalizeFootprintColors(input) ?? DEFAULT_FOOTPRINT_COLORS;
}

/** 按比例混合到黑（target=0）或白（target=255），用于从底色派生海面与陆地。 */
export function footprintShade(hex: string, target: 0 | 255, amount: number): string {
  const { r, g, b } = hexToRgb(normalizeHexColor(hex) ?? DEFAULT_UNLIT_COLOR);
  const ratio = Math.max(0, Math.min(1, amount));
  return rgbToHex(
    Math.round(r + (target - r) * ratio),
    Math.round(g + (target - g) * ratio),
    Math.round(b + (target - b) * ratio),
  );
}

/** #rrggbb → rgba(...)，让已点亮色可以带透明度铺在底图上。 */
export function footprintAlpha(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(normalizeHexColor(hex) ?? LIT_CITY_COLOR);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

/**
 * 中国地图的省份分界线要画在雾层之上：细、半透明，朦胧可见但不抢城市点位。
 */
export const CHINA_PROVINCE_STROKE = {
  color: 'rgba(96, 92, 80, 0.46)',
  minWidth: 0.4,
  maxWidth: 1.1,
  baseWidth: 0.7,
} as const;

const RAD = Math.PI / 180;

function mercatorY(lat: number): number {
  return Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2));
}

/** 世界地图：自然地球投影 + 太平洋居中。 */
export function createWorldProjection(width: number, height: number): GeoProjection {
  return geoNaturalEarth1()
    .rotate(WORLD_ROTATION)
    .fitExtent(
      [
        [20, 20],
        [Math.max(21, width - 20), Math.max(21, height - 20)],
      ],
      { type: 'Sphere' } as unknown as Feature<Geometry>,
    );
}

/**
 * 中国地图：墨卡托投影，按官方主图范围精确取景。
 * 不直接 fitExtent 一个矩形——墨卡托下经纬矩形的边是弯的，
 * 手动按经度跨度与墨卡托纬度跨度取比例，才能让 54°N / 18°N 正好贴住上下边距。
 */
export function createChinaProjection(width: number, height: number): GeoProjection {
  const lonSpan = (CHINA_MAIN_BOUNDS.east - CHINA_MAIN_BOUNDS.west) * RAD;
  const yNorth = mercatorY(CHINA_MAIN_BOUNDS.north);
  const ySouth = mercatorY(CHINA_MAIN_BOUNDS.south);
  const scale = Math.min((width - 60) / lonSpan, (height - 60) / (yNorth - ySouth));
  const centerLon = ((CHINA_MAIN_BOUNDS.west + CHINA_MAIN_BOUNDS.east) / 2) * RAD;
  const centerY = (yNorth + ySouth) / 2;
  return geoMercator()
    .scale(scale)
    .translate([width / 2 - scale * centerLon, height / 2 + scale * centerY]);
}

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
