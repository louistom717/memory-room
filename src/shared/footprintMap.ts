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
 * 中国模式下已点亮区域沿用的 v1.99 叠色比例：30% 点亮色叠在未点亮底图上，
 * 因此改「未点亮」时中国模式的点亮区域会跟着变；世界模式不使用该比例，保持不透明纯色。
 */
export const CHINA_LIT_FILL_ALPHA = 0.3;

/**
 * 已点亮城市的行政边界描边：由「边界线」色单独控制，与区域填充互不派生。
 * 边界数据按官方 adcode 取自 DataV GeoAtlas，见 public/geo/SOURCES.json。
 */
export const CITY_BOUNDARY_STROKE = {
  color: 'rgba(36, 88, 78, 0.7)',
  width: 1.1,
} as const;

/**
 * 足迹默认配色 = 目前地图的观感：
 *   已点亮 #2f6f63（城市标记与区域填充）、未点亮 #e7e6e0（海面与雾层）、
 *   边界线 #24584e（点亮城市的行政区划描边）。
 * 三者独立保存，互不派生。
 */
export const DEFAULT_FOOTPRINT_COLORS: FootprintColors = {
  lit: LIT_CITY_COLOR,
  unlit: '#e7e6e0',
  border: '#24584e',
};

/** 校验用户保存的三档配色；任一缺失或非法都返回 null，由调用方回退默认值。 */
export function normalizeFootprintColors(input: unknown): FootprintColors | null {
  if (!input || typeof input !== 'object') return null;
  const value = input as Record<string, unknown>;
  const lit = normalizeHexColor(value.lit);
  const unlit = normalizeHexColor(value.unlit);
  const border = normalizeHexColor(value.border);
  return lit && unlit && border ? { lit, unlit, border } : null;
}

/** 读取展示用配色：每一档单独回退默认值，旧数据缺一档也能正常渲染。 */
export function resolveFootprintColors(input: unknown): FootprintColors {
  if (!input || typeof input !== 'object') return DEFAULT_FOOTPRINT_COLORS;
  const value = input as Record<string, unknown>;
  return {
    lit: normalizeHexColor(value.lit) ?? DEFAULT_FOOTPRINT_COLORS.lit,
    unlit: normalizeHexColor(value.unlit) ?? DEFAULT_FOOTPRINT_COLORS.unlit,
    border: normalizeHexColor(value.border) ?? DEFAULT_FOOTPRINT_COLORS.border,
  };
}

/** 按比例混合到黑（target=0）或白（target=255），用于从底色派生海面与陆地。 */
export function footprintShade(hex: string, target: 0 | 255, amount: number): string {
  const { r, g, b } = hexToRgb(normalizeHexColor(hex) ?? DEFAULT_FOOTPRINT_COLORS.unlit);
  const ratio = Math.max(0, Math.min(1, amount));
  return rgbToHex(
    Math.round(r + (target - r) * ratio),
    Math.round(g + (target - g) * ratio),
    Math.round(b + (target - b) * ratio),
  );
}

/** #rrggbb → rgba(...)，让区域填充、边界线与雾层可以带透明度铺在底图上。 */
export function footprintAlpha(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(normalizeHexColor(hex) ?? DEFAULT_FOOTPRINT_COLORS.lit);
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
