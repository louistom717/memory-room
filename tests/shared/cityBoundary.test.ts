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

/** 每个环按顺序取出坐标点，不做摊平，便于检查环内重复点。 */
function ringsOf(geometry: Geometry): Position[][] {
  if (geometry.type === 'Polygon') return geometry.coordinates;
  if (geometry.type === 'MultiPolygon') return geometry.coordinates.flat();
  return [];
}

function decimalPlaces(value: number): number {
  const text = String(value);
  const dot = text.indexOf('.');
  return dot < 0 ? 0 : text.length - dot - 1;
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
    // 固定到具体 commit，保证全量 ADM2 数据可复现。
    expect(entry?.url).toContain('/wmgeolab/geoBoundaries/blob/9469f09/');
    expect(entry?.modifications).toBeTruthy();
    expect(entry?.modifications).toMatch(/6 位小数/);
    expect(entry?.modifications).toMatch(/scripts\/build-china-cities\.mjs/);
  });
});

describe('边界几何精度', () => {
  it('保留全量 ADM2 顶点并使用 6 位小数，而不是旧版的 4 位小数', () => {
    let total = 0;
    let precise = 0;
    for (const feature of boundariesRaw.features) {
      for (const [lng, lat] of positionsOf(feature.geometry)) {
        total += 1;
        expect(decimalPlaces(lng)).toBeLessThanOrEqual(6);
        expect(decimalPlaces(lat)).toBeLessThanOrEqual(6);
        if (decimalPlaces(lng) > 4 || decimalPlaces(lat) > 4) precise += 1;
      }
    }
    // 旧文件全量 8,856 个坐标；全量 ADM2 子集保留岛屿与全部环，坐标数应超过 9,000。
    expect(total).toBeGreaterThan(9000);
    // 绝大多数坐标保留 5–6 位小数，证明没有退回旧的 4 位小数截断。
    expect(precise / total).toBeGreaterThan(0.9);
  });

  it('所有环有效：至少 4 个点、首尾闭合、没有连续重复点', () => {
    for (const feature of boundariesRaw.features) {
      for (const ring of ringsOf(feature.geometry)) {
        expect(ring.length).toBeGreaterThanOrEqual(4);
        expect(ring[0]).toEqual(ring[ring.length - 1]);
        for (let i = 1; i < ring.length; i += 1) {
          expect(ring[i]).not.toEqual(ring[i - 1]);
        }
      }
    }
  });

  it('索引覆盖 cities.json 里除直辖市、三沙与台湾外的全部城市，且不包含多余编码', () => {
    const index = buildCityBoundaryIndex(boundariesRaw);
    const chinaCities = cities.filter((city) => city.country === '中国');
    const absent = ['CN-SANSHA', 'CN-TAIPEI', 'CN-KAOHSIUNG', 'CN-TAICHUNG', 'CN-TAINAN', 'CN-HUALIEN', 'CN-KENTING'];
    const expected = chinaCities.filter(
      (city) => !(city.code in REGION_PROVINCE_BY_CODE) && !absent.includes(city.code),
    );
    expect(expected.length).toBe(164);
    expect(index.size).toBe(expected.length);
    for (const city of expected) expect(index.has(city.code)).toBe(true);
    const knownCodes = new Set(chinaCities.map((city) => city.code));
    for (const code of index.keys()) expect(knownCodes.has(code)).toBe(true);
  });

  it('每个要素都是完整几何，编码数组非空且不含空字符串', () => {
    for (const feature of boundariesRaw.features) {
      expect(feature.geometry.type).toMatch(/^(Polygon|MultiPolygon)$/);
      expect(Array.isArray(feature.properties.codes)).toBe(true);
      expect(feature.properties.codes.length).toBeGreaterThan(0);
      expect(feature.properties.codes.every((code) => typeof code === 'string' && code.length > 0)).toBe(true);
    }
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

  it('描边比填充更深且足够细，屏幕线宽保持不变', () => {
    expect(CITY_BOUNDARY_STROKE.width).toBeGreaterThan(0.5);
    expect(CITY_BOUNDARY_STROKE.width).toBeLessThan(2);
    expect(CITY_BOUNDARY_STROKE).not.toHaveProperty('minWidth');
    expect(CITY_BOUNDARY_STROKE).not.toHaveProperty('maxWidth');
  });
});
