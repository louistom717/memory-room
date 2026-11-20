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
) as { code: string; nameZh: string; country: string; lng: number; lat: number }[];
const chinaProvinces = JSON.parse(
  readFileSync(new URL('../../public/geo/china-provinces.json', import.meta.url), 'utf8'),
) as FeatureCollection<Geometry>;
const sources = JSON.parse(
  readFileSync(new URL('../../public/geo/SOURCES.json', import.meta.url), 'utf8'),
) as { files: { file: string; license: string; url: string; modifications?: string }[] };
const registry = JSON.parse(
  readFileSync(new URL('../../scripts/data/city-boundaries.json', import.meta.url), 'utf8'),
) as {
  cities: { code: string; adcode: string; officialName: string; level: string; province: string; status: string }[];
  regionOutlines: { code: string; status: string }[];
  unavailable: { code: string; reason: string; status: string }[];
  bounds: { cityBoundaries: number; provinceOutlines: number; markerOnly: number };
  simplifyTolerance: number;
  source: { name: string; url: string; license: string; licenseUrl: string };
};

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

function pointInRing(point: Position, ring: Position[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const crosses = yi > point[1] !== yj > point[1]
      && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

/** 点是否落在多边形内：外环命中且不落入任何一个洞。 */
function pointInPolygon(point: Position, polygon: Position[][]): boolean {
  if (!pointInRing(point, polygon[0])) return false;
  return !polygon.slice(1).some((hole) => pointInRing(point, hole));
}

function pointInGeometry(point: Position, geometry: Geometry): boolean {
  if (geometry.type === 'Polygon') return pointInPolygon(point, geometry.coordinates);
  if (geometry.type === 'MultiPolygon') {
    return geometry.coordinates.some((polygon) => pointInPolygon(point, polygon));
  }
  return false;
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
  it('只缺少有明确说明的城市：景区/镇、台湾城市与三沙均不画边界', () => {
    const index = buildCityBoundaryIndex(boundariesRaw);
    const chinaCities = cities.filter((city) => city.country === '中国');
    expect(chinaCities.length).toBeGreaterThan(150);
    const missing = chinaCities
      .filter((city) => !index.has(city.code) && !(city.code in REGION_PROVINCE_BY_CODE))
      .map((city) => city.code)
      .sort();
    expect(missing).toEqual([
      'CN-CHANGBAISHAN',
      'CN-HUALIEN',
      'CN-KANAS',
      'CN-KAOHSIUNG',
      'CN-KENTING',
      'CN-QINGHAIHU',
      'CN-SANSHA',
      'CN-TAICHUNG',
      'CN-TAINAN',
      'CN-TAIPEI',
      'CN-WUTAISHAN',
      'CN-WUZHEN',
      'CN-ZHOUZHUANG',
    ]);
    // 每一个“查不到/不画”的城市都必须在对照表里写明原因。
    const reasons = new Map(registry.unavailable.map((entry) => [entry.code, entry.reason]));
    for (const code of missing) {
      expect(reasons.get(code), `${code} 缺少不画边界的原因`).toBeTruthy();
      expect(reasons.get(code)).not.toMatch(/近似|推断|仿造/);
    }
    expect(registry.unavailable).toHaveLength(missing.length);
  });

  it('登记表条目数与统计一致，无法取得边界的城市仍保留标记点坐标', () => {
    expect(registry.bounds).toEqual({ cityBoundaries: 158, provinceOutlines: 6, markerOnly: 13 });
    expect(registry.cities).toHaveLength(registry.bounds.cityBoundaries);
    expect(registry.regionOutlines).toHaveLength(registry.bounds.provinceOutlines);
    expect(registry.unavailable).toHaveLength(registry.bounds.markerOnly);
    for (const entry of registry.unavailable) {
      expect(entry.status).toBe('marker-only');
      expect(entry.reason.trim().length).toBeGreaterThan(8);
      const city = cities.find((item) => item.code === entry.code);
      expect(city, `${entry.code} 应保留标记点`).toBeTruthy();
      expect(Number.isFinite(city?.lng)).toBe(true);
      expect(Number.isFinite(city?.lat)).toBe(true);
    }
    // 台湾城市与垦丁的原因必须是“查不到”，不能写成推断或近似。
    for (const code of ['CN-TAIPEI', 'CN-KAOHSIUNG', 'CN-TAICHUNG', 'CN-TAINAN', 'CN-HUALIEN', 'CN-KENTING']) {
      expect(registry.unavailable.find((entry) => entry.code === code)?.reason).toContain('查不到');
    }
    // 三沙是可取得边界但主动不画，原因需写明与南海诸岛小图重复。
    expect(registry.unavailable.find((entry) => entry.code === 'CN-SANSHA')?.reason).toContain('南海诸岛');
  });

  it('直辖市与特别行政区沿用省级轮廓，六条登记在案', () => {
    expect(registry.regionOutlines.map((entry) => entry.code).sort()).toEqual(
      Object.keys(REGION_PROVINCE_BY_CODE).sort(),
    );
    for (const entry of registry.regionOutlines) {
      expect(entry.status).toBe('province-outline');
      expect(provinceFeatureByName(chinaProvinces, REGION_PROVINCE_BY_CODE[entry.code])).not.toBeNull();
    }
  });

  it('逐个城市与官方 adcode 对照：编码唯一、名称/级别/省份一致', () => {
    const index = buildCityBoundaryIndex(boundariesRaw);
    expect(registry.cities).toHaveLength(index.size);
    expect(index.size).toBe(158);
    const adcodes = new Set<string>();
    for (const entry of registry.cities) {
      const feature = index.get(entry.code);
      expect(feature, `${entry.code} 缺少边界`).toBeTruthy();
      expect(feature?.properties.adcode).toBe(entry.adcode);
      expect(feature?.properties.officialName).toBe(entry.officialName);
      expect(feature?.properties.level).toBe(entry.level);
      expect(feature?.properties.province).toBe(entry.province);
      expect(entry.adcode).toMatch(/^\d{6}$/);
      expect(adcodes.has(entry.adcode), `${entry.adcode} 被多个城市复用`).toBe(false);
      adcodes.add(entry.adcode);
      const city = cities.find((item) => item.code === entry.code);
      expect(city, `${entry.code} 不在城市清单里`).toBeTruthy();
    }
    // 直辖市与特别行政区复用省级轮廓，不能混进城市边界文件。
    for (const entry of registry.regionOutlines) expect(index.has(entry.code)).toBe(false);
  });

  it('每一个边界都有几何与编码，坐标落在主图范围内', () => {
    expect(boundariesRaw.type).toBe('FeatureCollection');
    expect(boundariesRaw.features.length).toBeGreaterThan(100);
    for (const feature of boundariesRaw.features) {
      expect(feature.geometry && feature.geometry.type).toBeTruthy();
      expect(feature.properties.codes.length).toBeGreaterThan(0);
      expect(feature.properties.adcode).toMatch(/^\d{6}$/);
      expect(feature.properties.officialName).toBeTruthy();
      expect(feature.properties.source).toBe('DataV GeoAtlas');
      expect(feature.properties.license).toContain('高德');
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

  it('素材来源与许可已记录：DataV/高德，逐城 adcode，非政府标准边界', () => {
    const entry = sources.files.find((file) => file.file === 'public/geo/china-cities.json');
    expect(entry).toBeTruthy();
    expect(entry?.license).toMatch(/DataV/);
    expect(entry?.license).toMatch(/高德/);
    expect(entry?.license).toMatch(/仅供学习|非.*政府/i);
    expect(entry?.url).toMatch(/^https:\/\/geo\.datav\.aliyun\.com\//);
    expect(entry?.modifications).toContain('scripts/data/city-boundaries.json');
    expect(entry?.modifications).toMatch(/adcode/);
    expect(entry?.modifications).toMatch(/GCJ-02/);
    expect(entry?.modifications).toMatch(/6 位小数/);
    // 来源与对照表必须能对上，避免报告与数据脱节。
    expect(registry.source.url).toContain('geo.datav.aliyun.com');
    expect(registry.source.license).toMatch(/仅供学习|高德/);
    expect(registry.source.licenseUrl).toMatch(/^https:\/\//);
  });
});

describe('边界几何精度', () => {
  it('保留 6 位小数并按 0.003° 抽稀，不再使用 4 位小数截断', () => {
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
    // 158 个地级/县级边界抽稀后仍有 7 万多个顶点，远高于旧版的 8,856 个。
    expect(total).toBeGreaterThan(60000);
    expect(precise / total).toBeGreaterThan(0.9);
    expect(registry.simplifyTolerance).toBe(0.003);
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

  it('城市标记点落在自己的边界内，只有临海的丹东点在岸线外', () => {
    const index = buildCityBoundaryIndex(boundariesRaw);
    const cityPoints = JSON.parse(
      readFileSync(new URL('../../public/cities/cities.json', import.meta.url), 'utf8'),
    ) as { code: string; nameZh: string; lng: number; lat: number }[];
    const outside: string[] = [];
    for (const [code, feature] of index) {
      const city = cityPoints.find((item) => item.code === code);
      if (!city || !pointInGeometry([city.lng, city.lat], feature.geometry)) outside.push(code);
    }
    expect(outside).toEqual(['CN-DANDONG']);
  });

  it('每个要素都是完整几何，编码数组非空且不含空字符串', () => {
    for (const feature of boundariesRaw.features) {
      expect(feature.geometry.type).toMatch(/^(Polygon|MultiPolygon)$/);
      expect(Array.isArray(feature.properties.codes)).toBe(true);
      expect(feature.properties.codes.length).toBe(1);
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
