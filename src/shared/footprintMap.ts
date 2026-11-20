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
 * 已点亮城市的标记色：与米色底图同属暖色系，低饱和深褐，层次清楚又不撞色。
 * 两种地图共用，不按模式区分。
 */
export const LIT_CITY_COLOR = '#7d6450';

/**
 * 已点亮城市的行政边界描边：颜色与线宽都由「边界线」色单独控制，不受填充与底图影响。
 * 边界数据按官方 adcode 取自 DataV GeoAtlas，见 public/geo/SOURCES.json。
 */
export const CITY_BOUNDARY_STROKE = {
  width: 1.1,
} as const;

/**
 * 足迹默认配色：以米色为底，点亮与边界用同色系的深浅变化拉开层次。
 *   已点亮 #7d6450（暖褐，城市标记与不透明区域填充）、
 *   未点亮 #ece5d8（米色，陆地、海面与未点亮区域）、
 *   边界线 #57483b（深褐，点亮城市的行政区划描边）。
 * 两种地图共用这一套默认值；三者独立保存，互不派生。
 */
export const DEFAULT_FOOTPRINT_COLORS: FootprintColors = {
  lit: LIT_CITY_COLOR,
  unlit: '#ece5d8',
  border: '#57483b',
};

/**
 * v1.99 的默认配色；迁移到当前默认。
 */
export const LEGACY_FOOTPRINT_COLORS: FootprintColors = {
  lit: '#2f6f63',
  unlit: '#e7e6e0',
  border: '#24584e',
};

/**
 * 上一版的默认配色；同样迁移到当前默认。只在这三档完全一致时触发，
 * 用户改过任意一档都视为自定义配色，原样保留。
 */
export const PREVIOUS_FOOTPRINT_COLORS: FootprintColors = {
  lit: '#52705f',
  unlit: '#e9e2d5',
  border: '#3f5548',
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

/** 是否恰好等于某套历史默认配色：只有三档整体一致才算旧默认，改过任意一档都视为自定义。 */
function isMigratableFootprintColors(colors: FootprintColors): boolean {
  return [LEGACY_FOOTPRINT_COLORS, PREVIOUS_FOOTPRINT_COLORS].some(
    (legacy) =>
      colors.lit === legacy.lit &&
      colors.unlit === legacy.unlit &&
      colors.border === legacy.border,
  );
}

/**
 * 把「恰好等于旧默认三档」的已保存配色迁移到新默认；其余情况原样返回，
 * 用户改过任意一档都视为自定义配色，不会被覆盖。
 */
export function migrateFootprintColors(
  input: FootprintColors | null | undefined,
): FootprintColors | null | undefined {
  if (!input) return input;
  const normalized = normalizeFootprintColors(input);
  if (normalized && isMigratableFootprintColors(normalized)) return { ...DEFAULT_FOOTPRINT_COLORS };
  return input;
}

/** 读取展示用配色：每一档单独回退默认值，旧数据缺一档也能正常渲染。 */
export function resolveFootprintColors(input: unknown): FootprintColors {
  if (!input || typeof input !== 'object') return DEFAULT_FOOTPRINT_COLORS;
  const value = input as Record<string, unknown>;
  const resolved: FootprintColors = {
    lit: normalizeHexColor(value.lit) ?? DEFAULT_FOOTPRINT_COLORS.lit,
    unlit: normalizeHexColor(value.unlit) ?? DEFAULT_FOOTPRINT_COLORS.unlit,
    border: normalizeHexColor(value.border) ?? DEFAULT_FOOTPRINT_COLORS.border,
  };
  // 旧默认三档整体迁移到新默认；缺档或改过任意一档都保留用户值。
  return isMigratableFootprintColors(resolved) ? DEFAULT_FOOTPRINT_COLORS : resolved;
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

/**
 * 中国地图的省份分界线：细、半透明，不抢城市点位。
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

/** 按当前缩放换算省界线宽：放大后线不加粗，保持细线。 */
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
