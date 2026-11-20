import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Feature, FeatureCollection, Polygon } from 'geojson';
import { buildCityBoundaryIndex } from '../../src/shared/cityBoundary.ts';
import { isCityRecord, type CityRecord } from '../../src/shared/cities.ts';
import { rewindForD3 } from '../../src/shared/footprintMap.ts';
import {
  CITY_MATCH_RADIUS_KM,
  haversineKm,
  isValidGeoPoint,
  resolveCityAt,
} from '../../src/shared/geoMatch.ts';

function city(code: string, nameZh: string, lng: number, lat: number): CityRecord {
  return { code, nameZh, nameEn: code, country: '中国', lng, lat };
}

function squareBoundary(
  codes: string[],
  west: number,
  south: number,
  east: number,
  north: number,
): Feature<Polygon> {
  return {
    type: 'Feature',
    properties: { codes },
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [west, south],
          [east, south],
          [east, north],
          [west, north],
          [west, south],
        ],
      ],
    },
  };
}

function indexOf(features: Feature<Polygon>[]) {
  const collection: FeatureCollection = { type: 'FeatureCollection', features };
  return buildCityBoundaryIndex(rewindForD3(collection));
}

async function loadRealCities(): Promise<CityRecord[]> {
  const raw = JSON.parse(
    await readFile(path.resolve(process.cwd(), 'public', 'cities', 'cities.json'), 'utf8'),
  ) as unknown;
  return Array.isArray(raw) ? raw.filter(isCityRecord) : [];
}

describe('geoMatch 坐标归属判定', () => {
  it('点落在行政边界内时按边界命中', () => {
    const boundaries = indexOf([squareBoundary(['TEST-A'], 100, 30, 101, 31)]);
    const cities = [city('TEST-A', '甲城', 100.5, 30.5)];

    const match = resolveCityAt({ lng: 100.4, lat: 30.6 }, boundaries, cities);

    expect(match?.kind).toBe('boundary');
    expect(match?.city.code).toBe('TEST-A');
    expect(match?.distanceKm).toBeNull();
  });

  it('边界优先于半径：界内同时靠近另一个城市中心时仍算边界城市', () => {
    const boundaries = indexOf([squareBoundary(['TEST-A'], 100, 30, 101, 31)]);
    const cities = [city('TEST-A', '甲城', 100.5, 30.5), city('TEST-B', '乙城', 100.4, 30.6)];

    const match = resolveCityAt({ lng: 100.4, lat: 30.6 }, boundaries, cities);

    expect(match?.city.code).toBe('TEST-A');
    expect(match?.kind).toBe('boundary');
  });

  it('边界外但距离城市中心在半径内时按半径命中', () => {
    const boundaries = indexOf([squareBoundary(['TEST-A'], 100, 30, 101, 31)]);
    const cities = [city('TEST-B', '乙城', 102, 30)];

    // 距乙城中心约 19 公里
    const match = resolveCityAt({ lng: 102.2, lat: 30 }, boundaries, cities);

    expect(match?.kind).toBe('radius');
    expect(match?.city.code).toBe('TEST-B');
    expect(match?.distanceKm).toBeGreaterThan(0);
    expect(match?.distanceKm).toBeLessThan(CITY_MATCH_RADIUS_KM);
  });

  it('最近城市超过半径阈值时判定无法识别，不做猜测', () => {
    const boundaries = indexOf([squareBoundary(['TEST-A'], 100, 30, 101, 31)]);
    const cities = [city('TEST-B', '乙城', 102, 30)];

    // 距乙城中心约 96 公里
    expect(resolveCityAt({ lng: 103, lat: 30 }, boundaries, cities)).toBeNull();
  });

  it('多个城市时选最近的一个', () => {
    const cities = [city('TEST-A', '甲城', 100, 30), city('TEST-B', '乙城', 101, 30)];
    const match = resolveCityAt({ lng: 100.8, lat: 30 }, new Map(), cities);
    expect(match?.city.code).toBe('TEST-B');
  });

  it('真实数据：平遥县城落在平遥边界内，杭州按半径命中', async () => {
    const raw = JSON.parse(
      await readFile(path.resolve(process.cwd(), 'public', 'geo', 'china-cities.json'), 'utf8'),
    ) as unknown;
    const boundaries = buildCityBoundaryIndex(rewindForD3(raw as FeatureCollection));
    const cities = await loadRealCities();

    const pingyao = resolveCityAt({ lng: 112.175, lat: 37.1892 }, boundaries, cities);
    expect(pingyao?.city.code).toBe('CN-PINGYAO');
    expect(pingyao?.kind).toBe('boundary');

    const hangzhou = resolveCityAt({ lng: 120.1551, lat: 30.2741 }, boundaries, cities);
    expect(hangzhou?.city.code).toBe('CN-HANGZHOU');
    expect(hangzhou?.kind).toBe('radius');
  });

  it('真实数据：大洋中央的坐标识别不出城市', async () => {
    const cities = await loadRealCities();
    expect(resolveCityAt({ lng: -140, lat: -30 }, new Map(), cities)).toBeNull();
  });
});

describe('geoMatch 工具函数', () => {
  it('haversine 距离与已知量级一致', () => {
    const distance = haversineKm({ lng: 120, lat: 30 }, { lng: 120, lat: 31 });
    expect(distance).toBeGreaterThan(110);
    expect(distance).toBeLessThan(112);
  });

  it('拒绝非法坐标与 0,0 占位坐标', () => {
    expect(isValidGeoPoint(112.1, 37.2)).toBe(true);
    expect(isValidGeoPoint(0, 0)).toBe(false);
    expect(isValidGeoPoint(Number.NaN, 30)).toBe(false);
    expect(isValidGeoPoint(181, 30)).toBe(false);
    expect(isValidGeoPoint(120, 91)).toBe(false);
  });

  it('坐标非法时直接返回 null', () => {
    const cities = [city('TEST-A', '甲城', 100, 30)];
    expect(resolveCityAt({ lng: 0, lat: 0 }, new Map(), cities)).toBeNull();
  });
});
