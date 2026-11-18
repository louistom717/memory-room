import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { FeatureCollection, Geometry, Position } from 'geojson';
import {
  REGION_PROVINCE_BY_CODE,
  buildCityBoundaryIndex,
  provinceFeatureByName,
  type CityBoundaryFeature,
} from '../../src/shared/cityBoundary.ts';
import { CITY_BOUNDARY_FILL, CITY_BOUNDARY_STROKE, CHINA_MAIN_BOUNDS } from '../../src/shared/footprintMap.ts';

const boundariesRaw = JSON.parse(
  readFileSync(new URL('../../public/geo/china-cities.json', import.meta.url), 'utf8'),
) as { type: string; features: CityBoundaryFeature[] };
const cities = JSON.parse(
  readFileSync(new URL('../../public/cities/cities.json', import.meta.url), 'utf8'),
) as { code: string; nameZh: string; country: string }[];
const chinaProvinces = JSON.parse(
  readFileSync(new URL('../../public/geo/china-provinces.json', import.meta.url), 'utf8'),
) as FeatureCollection<Geometry>;
const sources = JSON.parse(
  readFileSync(new URL('../../public/geo/SOURCES.json', import.meta.url), 'utf8'),
) as { files: { file: string; license: string; url: string; modifications?: string }[] };

function sampleFeature(codes: string[], type: 'Polygon' | 'Point' = 'Polygon'): CityBoundaryFeature {
  return {
    type: 'Feature',
    properties: { codes },
    geometry:
      type === 'Polygon'
        ? { type: 'Polygon', coordinates: [[[110, 30], [111, 30], [111, 31], [110, 30]]] }
        : { type: 'Point', coordinates: [110, 30] },
  };
}

/** 把 Polygon / MultiPolygon 的坐标全部摊平，方便逐点检查范围。 */
function positionsOf(geometry: Geometry): Position[] {
  if (geometry.type === 'Point') return [geometry.coordinates];
  if (geometry.type === 'MultiPoint' || geometry.type === 'LineString') return geometry.coordinates;
  if (geometry.type === 'MultiLineString' || geometry.type === 'Polygon') return geometry.coordinates.flat();
  if (geometry.type === 'MultiPolygon') return geometry.coordinates.flat(2);
  return [];
}

describe('城市边界索引', () => {
  it('按编码展开，一个行政边界可对应多个城市条目', () => {
    const index = buildCityBoundaryIndex({
      type: 'FeatureCollection',
      features: [sampleFeature(['CN-A', 'CN-B'])],
    });
    expect([...index.keys()]).toEqual(['CN-A', 'CN-B']);
    expect(index.get('CN-A')).toBe(index.get('CN-B'));
  });

  it('跳过没有几何或没有编码的条目，非法输入返回空索引', () => {
    const withoutGeometry = { ...sampleFeature(['CN-C']), geometry: null };
    const index = buildCityBoundaryIndex({
      type: 'FeatureCollection',
      features: [withoutGeometry, sampleFeature([]), sampleFeature(['CN-D'])],
    });
    expect([...index.keys()]).toEqual(['CN-D']);
    expect(buildCityBoundaryIndex(null).size).toBe(0);
    expect(buildCityBoundaryIndex({ features: 'nope' }).size).toBe(0);
  });

  it('同一编码只保留第一次出现的边界', () => {
    const first = sampleFeature(['CN-E']);
    const second = sampleFeature(['CN-E'], 'Point');
    const index = buildCityBoundaryIndex({ type: 'FeatureCollection', features: [first, second] });
    expect(index.get('CN-E')).toBe(first);
  });
});

describe('直辖市与特别行政区复用省级轮廓', () => {
  it('六个区域都映射到已有省份名，并且能在底图里找到同名要素', () => {
    expect(Object.keys(REGION_PROVINCE_BY_CODE).sort()).toEqual(
      ['CN-BEIJING', 'CN-CHONGQING', 'CN-HONGKONG', 'CN-MACAU', 'CN-SHANGHAI', 'CN-TIANJIN'].sort(),
    );
    for (const name of Object.values(REGION_PROVINCE_BY_CODE)) {
      expect(provinceFeatureByName(chinaProvinces, name)).not.toBeNull();
    }
    expect(provinceFeatureByName(chinaProvinces, '不存在的省份')).toBeNull();
  });
});

describe('城市边界数据完整性', () => {
  it('覆盖全部中国大陆城市，仅三沙与台湾城市没有边界（这些城市仍显示圆圈）', () => {
    const index = buildCityBoundaryIndex(boundariesRaw);
    const chinaCities = cities.filter((city) => city.country === '中国');
    expect(chinaCities.length).toBeGreaterThan(150);
    const missing = chinaCities
      .filter((city) => !index.has(city.code) && !(city.code in REGION_PROVINCE_BY_CODE))
      .map((city) => city.code)
      .sort();
    expect(missing).toEqual([
      'CN-HUALIEN',
      'CN-KAOHSIUNG',
      'CN-KENTING',
      'CN-SANSHA',
      'CN-TAICHUNG',
      'CN-TAINAN',
      'CN-TAIPEI',
    ]);
  });

  it('每一个边界都有几何与编码，坐标落在主图范围内', () => {
    expect(boundariesRaw.type).toBe('FeatureCollection');
    expect(boundariesRaw.features.length).toBeGreaterThan(100);
    for (const feature of boundariesRaw.features) {
      expect(feature.geometry && feature.geometry.type).toBeTruthy();
      expect(feature.properties.codes.length).toBeGreaterThan(0);
      for (const [lng, lat] of positionsOf(feature.geometry)) {
        expect(Number.isFinite(lng)).toBe(true);
        expect(Number.isFinite(lat)).toBe(true);
        // 台湾城市缺席，数据只覆盖主图范围
        expect(lng).toBeGreaterThanOrEqual(CHINA_MAIN_BOUNDS.west - 1);
        expect(lng).toBeLessThanOrEqual(CHINA_MAIN_BOUNDS.east + 1);
        expect(lat).toBeGreaterThanOrEqual(CHINA_MAIN_BOUNDS.south - 1);
        expect(lat).toBeLessThanOrEqual(CHINA_MAIN_BOUNDS.north + 1);
      }
    }
  });

  it('素材来源与开放许可已记录', () => {
    const entry = sources.files.find((file) => file.file === 'public/geo/china-cities.json');
    expect(entry).toBeTruthy();
    expect(entry?.license).toMatch(/PDDL|Public Domain/i);
    expect(entry?.url).toMatch(/^https:\/\//);
    expect(entry?.modifications).toBeTruthy();
  });
});

describe('点亮城市边界配色', () => {
  it('填充与底色明显不同但仍是半透明，描边比填充更深', () => {
    const alpha = Number(CITY_BOUNDARY_FILL.match(/,\s*([0-9.]+)\)$/)?.[1]);
    expect(alpha).toBeGreaterThan(0.18);
    expect(alpha).toBeLessThan(0.5);
    // 填充与底图 '#dcd9d0' 的色相明显不同：绿色通道高于红色通道
    const [r, g] = CITY_BOUNDARY_FILL.match(/(\d+),\s*(\d+),\s*(\d+)/)!.slice(1).map(Number);
    expect(g).toBeGreaterThan(r);
    const strokeAlpha = Number(CITY_BOUNDARY_STROKE.color.match(/,\s*([0-9.]+)\)$/)?.[1]);
    expect(strokeAlpha).toBeGreaterThan(alpha);
    expect(CITY_BOUNDARY_STROKE.width).toBeGreaterThan(0.5);
    expect(CITY_BOUNDARY_STROKE.width).toBeLessThan(2);
  });
});
