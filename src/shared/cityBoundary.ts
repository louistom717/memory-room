import type { Feature, FeatureCollection, Geometry } from 'geojson';

export interface CityBoundaryProperties {
  codes: string[];
  names?: string[];
  /** 该边界所属省份名 */
  province?: string;
  provinceAdcode?: string;
  /** 边界对应的官方 6 位行政区划代码（DataV GeoAtlas 按此取几何） */
  adcode?: string;
  /** 官方行政区名称，如「苏州市」「敦煌市」；用于核对城市标签与边界是否同一行政单元 */
  officialName?: string;
  /** city = 地级；district = 县级（县级市/县） */
  level?: 'city' | 'district';
  source?: string;
  license?: string;
}

export type CityBoundaryFeature = Feature<Geometry, CityBoundaryProperties>;

/**
 * 直辖市与特别行政区不是地级市，边界直接复用底图里的省级轮廓。
 */
export const REGION_PROVINCE_BY_CODE: Record<string, string> = {
  'CN-BEIJING': '北京市',
  'CN-SHANGHAI': '上海市',
  'CN-TIANJIN': '天津市',
  'CN-CHONGQING': '重庆市',
  'CN-HONGKONG': '香港特别行政区',
  'CN-MACAU': '澳门特别行政区',
};

/** 把城市边界数据按城市编码展开，一个行政边界可对应多个城市条目。 */
export function buildCityBoundaryIndex(raw: unknown): Map<string, CityBoundaryFeature> {
  const index = new Map<string, CityBoundaryFeature>();
  if (!raw || typeof raw !== 'object') return index;
  const features = (raw as FeatureCollection).features;
  if (!Array.isArray(features)) return index;
  for (const entry of features) {
    const feature = entry as CityBoundaryFeature | undefined;
    const codes = Array.isArray(feature?.properties?.codes)
      ? feature.properties.codes.filter((code): code is string => typeof code === 'string' && code.length > 0)
      : [];
    if (!feature?.geometry || codes.length === 0) continue;
    for (const code of codes) {
      if (!index.has(code)) index.set(code, feature);
    }
  }
  return index;
}

/** 在底图的省级轮廓里找同名省份，供直辖市与特别行政区使用。 */
export function provinceFeatureByName(
  china: FeatureCollection<Geometry>,
  name: string,
): Feature<Geometry> | null {
  return china.features.find((feature) => feature.properties?.name === name) ?? null;
}
