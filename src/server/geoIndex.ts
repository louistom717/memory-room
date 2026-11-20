import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { FeatureCollection, Geometry } from 'geojson';
import { buildCityBoundaryIndex, type CityBoundaryFeature } from '../shared/cityBoundary.ts';
import { isCityRecord, type CityRecord } from '../shared/cities.ts';
import { rewindForD3 } from '../shared/footprintMap.ts';
import { cityFromBoundary, resolveCityAt, type CityMatch } from '../shared/geoMatch.ts';

export interface CityGeoIndex {
  cities: CityRecord[];
  /** 拍摄坐标 → 城市；识别不了返回 null */
  resolve: (lng: number, lat: number) => CityMatch | null;
  /** 按城市编码取城市（含只出现在边界数据里的县级市/县） */
  cityByCode: (code: string) => CityRecord | null;
}

/** 依次在 public/（开发）与 dist/（构建产物）里找静态数据。 */
async function readStaticJson(relative: string): Promise<unknown> {
  for (const root of ['public', 'dist']) {
    try {
      const file = path.resolve(process.cwd(), root, relative);
      return JSON.parse(await readFile(file, 'utf8')) as unknown;
    } catch {
      // 换下一个候选目录
    }
  }
  return null;
}

async function buildIndex(): Promise<CityGeoIndex> {
  const [rawBoundaries, rawCities] = await Promise.all([
    readStaticJson('geo/china-cities.json'),
    readStaticJson('cities/cities.json'),
  ]);

  const cities: CityRecord[] = Array.isArray(rawCities) ? rawCities.filter(isCityRecord) : [];
  const boundaries: Map<string, CityBoundaryFeature> = rawBoundaries
    ? buildCityBoundaryIndex(rewindForD3(rawBoundaries as FeatureCollection<Geometry>))
    : new Map();

  const byCode = new Map<string, CityRecord>();
  for (const city of cities) byCode.set(city.code, city);
  for (const [code, feature] of boundaries) {
    if (!byCode.has(code)) byCode.set(code, cityFromBoundary(code, feature));
  }

  return {
    cities,
    resolve: (lng, lat) => resolveCityAt({ lng, lat }, boundaries, cities),
    cityByCode: (code) => byCode.get(code) ?? null,
  };
}

let cached: Promise<CityGeoIndex> | null = null;

/** 城市边界与城市库只加载一次；文件缺失时退化为空索引，不影响导入本身。 */
export function loadCityGeoIndex(): Promise<CityGeoIndex> {
  cached ??= buildIndex().catch(() => ({
    cities: [],
    resolve: () => null,
    cityByCode: () => null,
  }));
  return cached;
}
