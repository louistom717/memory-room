import { geoMercator, geoNaturalEarth1, type GeoProjection } from 'd3-geo';
import type { Feature, FeatureCollection, Geometry, Polygon } from 'geojson';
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
 * 南海诸岛小图的取景范围：主图只到 18°N，南海岛礁与海上国境线全部由右下角小图承载。
 * 范围略大于数据实际边界（约 108.2–122.8°E、3.4–24.6°N），四周留白，
 * 保证最南与最东端的线段不被裁掉，小图内每一段都能看清。
 */
export const CHINA_SOUTH_SEA_BOUNDS = {
  west: 106.8,
  east: 123.8,
  south: 2.5,
  north: 25.4,
} as const;

/**
 * 南海诸岛小图的取景框。
 * d3 的球面多边形要求外环顺时针，取景框也必须照此书写；
 * 若写成逆时针，d3 会把它理解成“全球减去该区域”，fitExtent 会把整个世界塞进小图。
 */
export function chinaSouthSeaFrame(): Feature<Polygon> {
  const { west, east, south, north } = CHINA_SOUTH_SEA_BOUNDS;
  return {
    type: 'Feature',
    properties: {},
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [west, south],
          [west, north],
          [east, north],
          [east, south],
          [west, south],
        ],
      ],
    },
  };
}

/**
 * 已点亮城市的填充与标记色：深海蓝，压在青蓝底图上一眼可辨。
 * 两种地图共用，不按模式区分。
 */
export const LIT_CITY_COLOR = '#0f2f45';

/**
 * 已点亮城市的行政边界描边：只有线宽是固定值，颜色完全由「边界线」这一档控制。
 * 边界数据按官方 adcode 取自 DataV GeoAtlas，见 public/geo/SOURCES.json。
 */
export const CITY_BOUNDARY_STROKE = {
  width: 0.6,
} as const;

/**
 * 足迹默认配色：一套蓝色系。
 *   已点亮 #0f2f45（深海蓝，城市标记与不透明区域填充）、
 *   未点亮 #4a8fa6（青蓝，海洋、陆地与未点亮城市区域）、
 *   边界线 #a9cfd9（浅雾蓝，省界、市界与海岸线的细描边）。
 * 两种地图共用这一套默认值；三者独立保存，互不派生。
 */
export const DEFAULT_FOOTPRINT_COLORS: FootprintColors = {
  lit: LIT_CITY_COLOR,
  unlit: '#4a8fa6',
  border: '#a9cfd9',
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
 * 上一版（灰绿系）的默认配色；迁移到当前默认。
 */
export const PREVIOUS_FOOTPRINT_COLORS: FootprintColors = {
  lit: '#52705f',
  unlit: '#e9e2d5',
  border: '#3f5548',
};

/**
 * 再上一版（米色系）的默认配色；同样迁移到当前蓝色系默认。
 * 只有三档整体完全一致才迁移，用户改过任意一档都视为自定义配色。
 */
export const BEIGE_FOOTPRINT_COLORS: FootprintColors = {
  lit: '#7d6450',
  unlit: '#ece5d8',
  border: '#57483b',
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
  return [LEGACY_FOOTPRINT_COLORS, PREVIOUS_FOOTPRINT_COLORS, BEIGE_FOOTPRINT_COLORS].some(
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
 * 单城颜色的最终取值：合法 #rrggbb 自定义色覆盖全局「已点亮」，未设置或非法值回退全局。
 * 两种地图共用，保证同一城市在世界/中国模式下颜色一致。
 */
export function resolveCityLitColor(custom: string | null | undefined, litColor: string): string {
  if (typeof custom === 'string' && /^#[0-9a-f]{6}$/i.test(custom.trim())) {
    return custom.trim().toLowerCase();
  }
  return litColor;
}

/**
 * 中国地图的省份分界线：只约定线宽，颜色由「边界线」这一档传入。
 * 省界与国境线比分市界更浓、稍粗，突出整体轮廓；放大时按比例收窄。
 */
export const CHINA_PROVINCE_STROKE = {
  minWidth: 0.55,
  maxWidth: 1.35,
  baseWidth: 1,
} as const;

/**
 * 市界分两层，颜色仍只取「边界线」一档，不新增配色项：
 *   - 未点亮区域：更淡（降低不透明度）、更细；
 *   - 已点亮城市：更浓、稍粗，让点亮部分的轮廓更突出。
 */
export const CHINA_CITY_STROKE = {
  litWidth: 0.9,
  litMinWidth: 0.45,
  litMaxWidth: 1.2,
  unlitWidth: 0.34,
  unlitMinWidth: 0.18,
  unlitMaxWidth: 0.4,
  unlitAlpha: 0.42,
} as const;

/** 按当前缩放换算市界线宽与不透明度；线宽始终收敛，避免放大后糊成一片。 */
export function chinaCityStroke(scale: number, lit: boolean): { lineWidth: number; alpha: number } {
  const safe = Number.isFinite(scale) && scale > 0 ? scale : 1;
  const base = lit ? CHINA_CITY_STROKE.litWidth : CHINA_CITY_STROKE.unlitWidth;
  const min = lit ? CHINA_CITY_STROKE.litMinWidth : CHINA_CITY_STROKE.unlitMinWidth;
  const max = lit ? CHINA_CITY_STROKE.litMaxWidth : CHINA_CITY_STROKE.unlitMaxWidth;
  return {
    lineWidth: Math.min(max, Math.max(min, base / safe)),
    alpha: lit ? 1 : CHINA_CITY_STROKE.unlitAlpha,
  };
}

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

/** 按当前缩放换算省界线宽：放大后线不加粗，保持细线；颜色只取「边界线」档。 */
export function chinaProvinceStroke(scale: number, color: string): { color: string; lineWidth: number } {
  const safe = Number.isFinite(scale) && scale > 0 ? scale : 1;
  return {
    color,
    lineWidth: Math.min(
      CHINA_PROVINCE_STROKE.maxWidth,
      Math.max(CHINA_PROVINCE_STROKE.minWidth, CHINA_PROVINCE_STROKE.baseWidth / safe),
    ),
  };
}

type Ring = number[][];

/** 平面鞋带公式：>0 为逆时针，<0 为顺时针。 */
function ringSignedArea(ring: Ring): number {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    sum += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  }
  return sum / 2;
}

/** d3-geo 的球面多边形要求外环顺时针、孔洞逆时针；与 RFC 7946 相反，这里统一纠正。 */
function rewindPolygon(polygon: Ring[]): Ring[] {
  return polygon.map((ring, index) => {
    const wantClockwise = index === 0;
    const isClockwise = ringSignedArea(ring) < 0;
    return isClockwise === wantClockwise ? ring : ring.slice().reverse();
  });
}

function rewindGeometry(geometry: Geometry): Geometry {
  if (geometry.type === 'Polygon') {
    return { ...geometry, coordinates: rewindPolygon(geometry.coordinates as Ring[]) };
  }
  if (geometry.type === 'MultiPolygon') {
    return { ...geometry, coordinates: (geometry.coordinates as Ring[][]).map(rewindPolygon) };
  }
  return geometry;
}

/**
 * 把 GeoJSON 环向修正为 d3-geo 的球面约定（外环顺时针）。
 * DataV / geoBoundaries 生成的多边形是 RFC 7946 的逆时针，直接交给 d3 会被理解成
 * “全球减去该区域”，填充后整块画布被铺满、省界与市界限也被挤到画布外，
 * 表现为整片同色、没有边界。渲染前统一走这里，两种地图的轮廓才一致。
 */
export function rewindForD3<T extends Feature<Geometry> | FeatureCollection<Geometry>>(object: T): T {
  if (object.type === 'FeatureCollection') {
    return {
      ...object,
      features: object.features.map((feature) => ({
        ...feature,
        geometry: rewindGeometry(feature.geometry),
      })),
    } as T;
  }
  return { ...object, geometry: rewindGeometry(object.geometry) } as T;
}
