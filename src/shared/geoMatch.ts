import { geoCentroid, geoContains } from 'd3-geo';
import type { CityBoundaryFeature } from './cityBoundary.ts';
import type { CityRecord } from './cities.ts';

export interface GeoPoint {
  lng: number;
  lat: number;
}

export type CityMatchKind = 'boundary' | 'radius';

export interface CityMatch {
  city: CityRecord;
  /** boundary = 点落在行政边界内；radius = 城市库没有边界，按城市中心距离兜底 */
  kind: CityMatchKind;
  /** 半径匹配时到城市中心的直线距离（公里）；边界命中为 null */
  distanceKm: number | null;
}

/**
 * 半径匹配阈值：城市库里没有行政边界的城市，按到城市中心的直线距离判断。
 * 取 50 公里，覆盖城区与近郊；再远就不猜了。
 */
export const CITY_MATCH_RADIUS_KM = 50;

const EARTH_RADIUS_KM = 6371;

export function isValidGeoPoint(lng: unknown, lat: unknown): boolean {
  return (
    typeof lng === 'number' &&
    typeof lat === 'number' &&
    Number.isFinite(lng) &&
    Number.isFinite(lat) &&
    Math.abs(lng) <= 180 &&
    Math.abs(lat) <= 90 &&
    !(lng === 0 && lat === 0)
  );
}

/** 两点间的球面直线距离（公里）。 */
export function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * 边界数据里出现的城市，如果城市库没有收录，就从边界本身补一条记录：
 * 名称取官方行政区名，坐标取几何中心。
 */
export function cityFromBoundary(code: string, feature: CityBoundaryFeature): CityRecord {
  const properties = feature.properties ?? ({} as CityBoundaryFeature['properties']);
  const [lng, lat] = geoCentroid(feature);
  const name = properties.officialName ?? properties.names?.[0] ?? code;
  return {
    code,
    nameZh: name,
    nameEn: name,
    country: '中国',
    province: properties.province,
    lng,
    lat,
  };
}

/**
 * 判断拍摄坐标属于哪座城市。
 *
 * 顺序：先查有行政边界的城市（点在多边形内），再退回城市库半径匹配；
 * 两者都对不上就返回 null —— 不做猜测。
 * boundaries 里的几何必须已按 d3 球面约定修正环向（rewindForD3）。
 */
export function resolveCityAt(
  point: GeoPoint,
  boundaries: ReadonlyMap<string, CityBoundaryFeature>,
  cities: readonly CityRecord[],
  radiusKm = CITY_MATCH_RADIUS_KM,
): CityMatch | null {
  if (!isValidGeoPoint(point.lng, point.lat)) return null;
  const coordinates: [number, number] = [point.lng, point.lat];

  for (const [code, feature] of boundaries) {
    if (!geoContains(feature, coordinates)) continue;
    const known = cities.find((city) => city.code === code);
    return { city: known ?? cityFromBoundary(code, feature), kind: 'boundary', distanceKm: null };
  }

  let nearest: { city: CityRecord; distanceKm: number } | null = null;
  for (const city of cities) {
    const distanceKm = haversineKm(point, city);
    if (!nearest || distanceKm < nearest.distanceKm) nearest = { city, distanceKm };
  }
  if (!nearest || nearest.distanceKm > radiusKm) return null;
  return { city: nearest.city, kind: 'radius', distanceKm: nearest.distanceKm };
}
