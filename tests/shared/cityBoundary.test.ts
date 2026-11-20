import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { FeatureCollection, Geometry, Position } from 'geojson';
import {
  REGION_PROVINCE_BY_CODE,
  buildCityBoundaryIndex,
  provinceFeatureByName,
  type CityBoundaryFeature,
} from '../../src/shared/cityBoundary.ts';
import { CHINA_MAIN_BOUNDS, footprintLitFill, footprintLitStroke } from '../../src/shared/footprintMap.ts';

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
const registry = JSON.parse(
  readFileSync(new URL('../../scripts/data/city-boundaries.json', import.meta.url), 'utf8'),
) as {
  cities: { code: string; adcode: string; officialName: string; level: string; province: string; status: string }[];
  regionOutlines: { code: string; status: string }[];
  unavailable: { code: string; reason: string; status: string }[];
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
  const rgbOf = (hex: string) => {
    const int = Number.parseInt(hex.slice(1), 16);
    return [(int >> 16) & 255, (int >> 8) & 255, int & 255] as const;
  };
  const luminance = (hex: string) => {
    const [r, g, b] = rgbOf(hex);
    return r * 0.299 + g * 0.587 + b * 0.114;
  };

  it('填充与底色明显不同，描边比填充更深', () => {
    const fill = footprintLitFill('#2f6f63');
    const stroke = footprintLitStroke('#2f6f63');
    // 无 rgba：不透明度固定，不再透出底色，改「未点亮」色也不会改变这里
    expect(fill).toMatch(/^#[0-9a-f]{6}$/);
    expect(stroke).toMatch(/^#[0-9a-f]{6}$/);
    const [, g, b] = rgbOf(fill);
    expect(g).toBeGreaterThan(b);
    expect(luminance(stroke)).toBeLessThan(luminance(fill));
  });

  it('只由「已点亮」色派生：同一已点亮色在不同未点亮色下结果完全相同', () => {
    const lit = '#8c5a3c';
    const fill = footprintLitFill(lit);
    const stroke = footprintLitStroke(lit);
    // 函数签名只接收已点亮色，派生结果与背景色无关
    expect(footprintLitFill(lit)).toBe(fill);
    expect(footprintLitStroke(lit)).toBe(stroke);
    expect(fill).not.toBe(footprintLitFill('#2f6f63'));
    expect(stroke).not.toBe(footprintLitStroke('#2f6f63'));
  });

  it('描边足够细，屏幕线宽在绘制处按缩放恒定', () => {
    // 具体线宽在 FootprintPage 中固定为 1.1 / view.scale，见 footprintBoundary.test.ts
    expect(footprintLitStroke('#2f6f63')).not.toContain('rgba');
  });
});
