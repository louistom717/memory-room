import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { FeatureCollection, Geometry, Position } from 'geojson';
import {
  REGION_PROVINCE_BY_CODE,
  buildCityBoundaryIndex,
  provinceFeatureByName,
  type CityBoundaryFeature,
} from '../../src/shared/cityBoundary.ts';
import { CITY_BOUNDARY_STROKE, CHINA_MAIN_BOUNDS } from '../../src/shared/footprintMap.ts';

interface BlockFeature {
  type: 'Feature';
  properties: {
    adcode?: string;
    name?: string;
    level?: string;
    province?: string;
    provinceAdcode?: string;
    codes?: string[];
    officialName?: string;
    source?: string;
    license?: string;
  };
  geometry: Geometry;
}

const boundariesRaw = JSON.parse(
  readFileSync(new URL('../../public/geo/china-cities.json', import.meta.url), 'utf8'),
) as { type: string; features: CityBoundaryFeature[] };
const prefecturesRaw = JSON.parse(
  readFileSync(new URL('../../public/geo/china-prefectures.json', import.meta.url), 'utf8'),
) as { type: string; features: BlockFeature[] };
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
  source: { name: string; url: string; license: string; licenseUrl: string };
};

const prefectureByAdcode = new Map<string, BlockFeature>();
const prefectureByCode = new Map<string, BlockFeature>();
for (const feature of prefecturesRaw.features) {
  if (feature.properties.adcode) prefectureByAdcode.set(feature.properties.adcode, feature);
  for (const code of feature.properties.codes ?? []) prefectureByCode.set(code, feature);
}
const supplementalByCode = buildCityBoundaryIndex(boundariesRaw);

/** 城市编码 → 同源轮廓：地级市取市块，县级目的地取同级补充边界。 */
function boundaryFor(code: string, adcode: string): BlockFeature | CityBoundaryFeature | undefined {
  return supplementalByCode.get(code) ?? prefectureByCode.get(code) ?? prefectureByAdcode.get(adcode);
}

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
    const chinaCities = cities.filter((city) => city.country === '中国');
    expect(chinaCities.length).toBeGreaterThan(150);
    const missing = chinaCities
      .filter((city) => !prefectureByCode.has(city.code)
        && !supplementalByCode.has(city.code)
        && !(city.code in REGION_PROVINCE_BY_CODE))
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
    expect(registry.bounds).toEqual({ cityBoundaries: 352, provinceOutlines: 6, markerOnly: 13 });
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
    expect(registry.cities).toHaveLength(352);
    const adcodes = new Set<string>();
    for (const entry of registry.cities) {
      const feature = boundaryFor(entry.code, entry.adcode);
      expect(feature, `${entry.code} 缺少同源轮廓`).toBeTruthy();
      const props = (feature?.properties ?? {}) as {
        adcode?: string;
        officialName?: string;
        name?: string;
        level?: string;
        province?: string;
      };
      expect(props.adcode).toBe(entry.adcode);
      expect(props.officialName ?? props.name).toBe(entry.officialName);
      expect(props.level).toBe(entry.level);
      expect(props.province).toBe(entry.province);
      expect(entry.adcode).toMatch(/^\d{6}$/);
      expect(adcodes.has(entry.adcode), `${entry.adcode} 被多个城市复用`).toBe(false);
      adcodes.add(entry.adcode);
      const city = cities.find((item) => item.code === entry.code);
      expect(city, `${entry.code} 不在城市清单里`).toBeTruthy();
    }
    // 直辖市与特别行政区复用省级轮廓，不能混进市块或县级补充。
    for (const entry of registry.regionOutlines) {
      expect(prefectureByCode.has(entry.code)).toBe(false);
      expect(supplementalByCode.has(entry.code)).toBe(false);
    }
  });

  it('全国 332 个地级行政区全部可选，点亮后填充同 adcode 市块', () => {
    const prefectureUnits = prefecturesRaw.features.filter(
      (feature) => feature.properties.level === 'city'
        && /00$/.test(feature.properties.adcode ?? ''),
    );
    expect(prefectureUnits).toHaveLength(332);
    const registryByAdcode = new Map(registry.cities.map((entry) => [entry.adcode, entry]));
    for (const feature of prefectureUnits) {
      const entry = registryByAdcode.get(feature.properties.adcode ?? '');
      expect(
        entry,
        `${feature.properties.adcode} ${feature.properties.name} 没有可选城市`,
      ).toBeTruthy();
      // 点亮时按 codes 反查市块：编码必须落在同一块官方市界上。
      expect(feature.properties.codes).toContain(entry?.code);
      expect(cities.some((city) => city.code === entry?.code)).toBe(true);
    }
    // 抽样：新增城市点亮后填充的是自己的市块，不是邻市。
    for (const [code, adcode, name] of [
      ['CN-130500', '130500', '邢台市'],
      ['CN-210300', '210300', '鞍山市'],
      ['CN-152500', '152500', '锡林郭勒盟'],
      ['CN-532600', '532600', '文山壮族苗族自治州'],
      ['CN-540300', '540300', '昌都市'],
    ] as const) {
      const feature = prefectureByCode.get(code);
      expect(feature?.properties.adcode, `${code} 未指向 ${adcode}`).toBe(adcode);
      expect(feature?.properties.name).toBe(name);
      expect(prefectureByAdcode.get(adcode)).toBe(feature);
      expect(cities.some((city) => city.code === code)).toBe(true);
    }
  });

  it('县级补充边界只覆盖不在地级分区中的目的地', () => {
    expect(boundariesRaw.type).toBe('FeatureCollection');
    expect(boundariesRaw.features).toHaveLength(20);
    for (const feature of boundariesRaw.features) {
      expect(feature.geometry && feature.geometry.type).toBeTruthy();
      expect(feature.properties.codes.length).toBe(1);
      expect(feature.properties.adcode).toMatch(/^\d{6}$/);
      expect(feature.properties.officialName).toBeTruthy();
      expect(feature.properties.source).toBe('DataV GeoAtlas');
      expect(feature.properties.license).toContain('高德');
      // 地级市已由市块覆盖，补充文件里不应重复出现同一个 adcode。
      expect(prefectureByAdcode.has(feature.properties.adcode ?? ''), `${feature.properties.adcode} 与市块重复`).toBe(false);
      for (const [lng, lat] of positionsOf(feature.geometry)) {
        expect(Number.isFinite(lng)).toBe(true);
        expect(Number.isFinite(lat)).toBe(true);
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
  it('全部同源轮廓保留 6 位小数，未做抽稀或拟合', () => {
    let total = 0;
    let precise = 0;
    for (const feature of [...prefecturesRaw.features, ...boundariesRaw.features]) {
      for (const [lng, lat] of positionsOf(feature.geometry)) {
        total += 1;
        expect(decimalPlaces(lng)).toBeLessThanOrEqual(6);
        expect(decimalPlaces(lat)).toBeLessThanOrEqual(6);
        if (decimalPlaces(lng) > 4 || decimalPlaces(lat) > 4) precise += 1;
      }
    }
    // 全国 475 个市块 + 20 个县级目的地，原始高德精度下约 17 万个顶点。
    expect(total).toBeGreaterThan(150000);
    expect(precise / total).toBeGreaterThan(0.9);
  });

  it('所有环有效：至少 4 个点、首尾闭合、没有连续重复点', () => {
    for (const feature of [...prefecturesRaw.features, ...boundariesRaw.features]) {
      for (const ring of ringsOf(feature.geometry)) {
        expect(ring.length).toBeGreaterThanOrEqual(4);
        expect(ring[0]).toEqual(ring[ring.length - 1]);
        for (let i = 1; i < ring.length; i += 1) {
          expect(ring[i]).not.toEqual(ring[i - 1]);
        }
      }
    }
  });

  it('城市标记点落在自己的同源边界内，只有临海的丹东点在岸线外', () => {
    const cityPoints = JSON.parse(
      readFileSync(new URL('../../public/cities/cities.json', import.meta.url), 'utf8'),
    ) as { code: string; nameZh: string; lng: number; lat: number }[];
    const outside: string[] = [];
    for (const entry of registry.cities) {
      const feature = boundaryFor(entry.code, entry.adcode);
      const city = cityPoints.find((item) => item.code === entry.code);
      if (!feature || !city || !pointInGeometry([city.lng, city.lat], feature.geometry)) outside.push(entry.code);
    }
    expect(outside).toEqual(['CN-DANDONG']);
  });

  it('每个县级补充要素都是完整几何，编码数组非空且不含空字符串', () => {
    for (const feature of boundariesRaw.features) {
      expect(feature.geometry.type).toMatch(/^(Polygon|MultiPolygon)$/);
      expect(Array.isArray(feature.properties.codes)).toBe(true);
      expect(feature.properties.codes.length).toBe(1);
      expect(feature.properties.codes.every((code) => typeof code === 'string' && code.length > 0)).toBe(true);
    }
  });
});

describe('点亮城市边界描边', () => {
  it('只保留线宽，颜色完全交给「边界线」色，足够细且屏幕线宽保持不变', () => {
    // 不再内置写死半透明颜色，描边颜色由用户选择的边界线色直接决定。
    expect(CITY_BOUNDARY_STROKE).not.toHaveProperty('color');
    expect(CITY_BOUNDARY_STROKE.width).toBeGreaterThan(0.3);
    expect(CITY_BOUNDARY_STROKE.width).toBeLessThan(1);
    // 不设置最小/最大像素宽度，放大时相对轮廓自然收细。
    expect(CITY_BOUNDARY_STROKE).not.toHaveProperty('minWidth');
    expect(CITY_BOUNDARY_STROKE).not.toHaveProperty('maxWidth');
  });
});
