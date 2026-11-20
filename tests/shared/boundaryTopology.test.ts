import { readFileSync } from 'node:fs';
import polygonClipping from 'polygon-clipping';
import { describe, expect, it } from 'vitest';

type Pair = [number, number];
type Ring = Pair[];
type Poly = Ring[];
type MultiPoly = Poly[];

interface AdminGeometry {
  type: 'Polygon' | 'MultiPolygon';
  coordinates: Poly | MultiPoly;
}

interface AdminFeature {
  properties: {
    name?: string;
    province?: string;
    provinceAdcode?: string;
    codes?: string[];
    adcode?: string;
    officialName?: string;
    level?: string;
    source?: string;
  };
  geometry: AdminGeometry;
}

const readCollection = (url: URL): AdminFeature[] =>
  (JSON.parse(readFileSync(url, 'utf8')) as { features: AdminFeature[] }).features;

const adm2 = readCollection(new URL('../../scripts/data/china-adm2.json', import.meta.url));
const provinces = readCollection(new URL('../../public/geo/china-provinces.json', import.meta.url));
const cities = readCollection(new URL('../../public/geo/china-cities.json', import.meta.url));
const sources = JSON.parse(readFileSync(new URL('../../public/geo/SOURCES.json', import.meta.url), 'utf8')) as {
  files: { file: string; license: string; url?: string; modifications?: string }[];
};
const registry = JSON.parse(
  readFileSync(new URL('../../scripts/data/city-boundaries.json', import.meta.url), 'utf8'),
) as {
  cities: { code: string; adcode: string; officialName: string; level: string; province: string; provinceCode: string }[];
  regionOutlines: { code: string; province: string }[];
  unavailable: { code: string; reason: string }[];
};

function toMultiPolygon(geometry: AdminGeometry): MultiPoly {
  return geometry.type === 'Polygon' ? [geometry.coordinates as Poly] : (geometry.coordinates as MultiPoly);
}

function ringArea(ring: Ring): number {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    sum += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  }
  return sum / 2;
}

/** 外环减去全部内环；并集结果里偶尔出现的洞也按实际面积计算。 */
function multiArea(multi: MultiPoly): number {
  let total = 0;
  for (const polygon of multi) {
    total += Math.abs(ringArea(polygon[0]));
    for (const hole of polygon.slice(1)) total -= Math.abs(ringArea(hole));
  }
  return total;
}

function eachRing(geometry: AdminGeometry, cb: (ring: Ring) => void): void {
  const polygons: Poly[] =
    geometry.type === 'Polygon' ? [geometry.coordinates as Poly] : (geometry.coordinates as MultiPoly);
  for (const polygon of polygons) for (const ring of polygon) cb(ring);
}

function unionUnits(units: AdminFeature[]): MultiPoly {
  const polygons = units.map((unit) => toMultiPolygon(unit.geometry));
  if (polygons.length === 1) return polygons[0];
  return polygonClipping.union(polygons[0], ...polygons.slice(1));
}

/** 把所有环的顶点按 6 位小数去重排序，用于判断两块几何是否共用完全相同的顶点。 */
function vertexKey(multi: MultiPoly): string {
  const points = new Set<string>();
  for (const polygon of multi) {
    for (const ring of polygon) {
      for (const [lng, lat] of ring) points.add(`${lng.toFixed(6)},${lat.toFixed(6)}`);
    }
  }
  return [...points].sort().join('|');
}

function segmentKey(a: Pair, b: Pair): string {
  const left = `${a[0].toFixed(6)},${a[1].toFixed(6)}`;
  const right = `${b[0].toFixed(6)},${b[1].toFixed(6)}`;
  return left < right ? `${left}|${right}` : `${right}|${left}`;
}

const unitsByProvince = new Map<string, AdminFeature[]>();
for (const feature of adm2) {
  const province = feature.properties.province ?? '';
  const list = unitsByProvince.get(province) ?? [];
  list.push(feature);
  unitsByProvince.set(province, list);
}

describe('省市边界同源', () => {
  it('每个省份的轮廓与省内全部城市单元合并结果完全重合', () => {
    expect(provinces.length).toBe(34);
    let compared = 0;
    for (const province of provinces) {
      const name = province.properties.name ?? '';
      const units = unitsByProvince.get(name) ?? [];
      expect(units.length, `${name} 没有 ADM2 单元`).toBeGreaterThan(0);

      const merged = unionUnits(units);
      const outline = toMultiPolygon(province.geometry);
      const outlineArea = multiArea(outline);
      expect(outlineArea).toBeGreaterThan(0);

      // 边界点最大偏差为 0：省界与城市并集共用同一批顶点，不是两套各自简化的轮廓。
      expect(vertexKey(outline), `${name} 省界与城市并集顶点不同`).toBe(vertexKey(merged));

      // 对称差为 0：既没有缝隙，也没有跨省溢出。
      const diffArea = multiArea(polygonClipping.xor(outline, merged));
      expect(diffArea / outlineArea, `${name} 省界与城市并集存在面积差`).toBeLessThan(1e-9);

      // 单元面积之和等于并集面积：相邻城市之间不重叠。
      const sumArea = units.reduce((sum, unit) => sum + multiArea(toMultiPolygon(unit.geometry)), 0);
      expect(Math.abs(sumArea - multiArea(merged)) / outlineArea, `${name} 城市面积之和不等于并集`).toBeLessThan(
        1e-9,
      );
      compared += 1;
    }
    expect(compared).toBe(34);
  });

  it('全部 ADM2 单元都有省份归属，并且每个省都有省界要素', () => {
    expect(adm2.length).toBeGreaterThan(2300);
    expect(adm2.filter((feature) => !feature.properties.province)).toEqual([]);
    const outlineNames = new Set(provinces.map((feature) => feature.properties.name));
    const orphans = [...unitsByProvince.keys()].filter((name) => !outlineNames.has(name));
    expect(orphans).toEqual([]);
  });

  it('城市单元之间不重叠、省内不留缝', () => {
    const counts = new Map<string, number>();
    for (const feature of adm2) {
      eachRing(feature.geometry, (ring) => {
        for (let i = 1; i < ring.length; i += 1) {
          const key = segmentKey(ring[i - 1], ring[i]);
          counts.set(key, (counts.get(key) ?? 0) + 1);
        }
      });
    }

    // 一条边最多被两个城市共用；出现三次及以上说明城市多边形互相重叠。
    const overlapped = [...counts].filter(([, count]) => count > 2).map(([key]) => key);
    expect(overlapped).toEqual([]);

    // 只出现一次的边必须是省界（或国界）上的边；留在省内的独边就是没被任何城市覆盖的缝隙。
    const provinceSegments = new Set<string>();
    for (const feature of provinces) {
      eachRing(feature.geometry, (ring) => {
        for (let i = 1; i < ring.length; i += 1) provinceSegments.add(segmentKey(ring[i - 1], ring[i]));
      });
    }
    const gaps = [...counts].filter(([key, count]) => count === 1 && !provinceSegments.has(key)).map(([key]) => key);
    expect(gaps).toEqual([]);

    // 数据规模兜底：确保上面的检查确实遍历了完整分区，而不是空集。
    expect(counts.size).toBeGreaterThan(80000);
    expect([...counts.values()].filter((count) => count === 2).length).toBeGreaterThan(70000);
  });
});

describe('应用内城市边界按官方 adcode 取自 DataV', () => {
  it('每个城市边界都带官方 adcode/名称/级别，与对照表逐条一致', () => {
    expect(cities.length).toBe(registry.cities.length);
    expect(cities.length).toBe(158);
    const byCode = new Map(registry.cities.map((entry) => [entry.code, entry]));
    const adcodes = new Set<string>();
    for (const city of cities) {
      const codes = city.properties.codes ?? [];
      // 一个边界只对应一个城市，避免早期“多城市共用同一行政单元”的错配。
      expect(codes).toHaveLength(1);
      const entry = byCode.get(codes[0]);
      expect(entry, `${codes[0]} 不在对照表里`).toBeTruthy();
      expect(city.properties.adcode).toBe(entry?.adcode);
      expect(city.properties.officialName).toBe(entry?.officialName);
      expect(city.properties.level).toBe(entry?.level);
      expect(city.properties.province).toBe(entry?.province);
      expect(city.properties.provinceAdcode).toBe(entry?.provinceCode);
      expect(city.properties.source).toBe('DataV GeoAtlas');
      // 地级市 adcode 以 00 结尾，县级市/县不是；级别必须与编码形态一致。
      expect(city.properties.adcode).toMatch(/^\d{6}$/);
      expect(city.properties.level).toBe(city.properties.adcode?.endsWith('00') ? 'city' : 'district');
      expect(adcodes.has(city.properties.adcode!)).toBe(false);
      adcodes.add(city.properties.adcode!);
    }
    expect(adcodes.size).toBe(158);
  });

  it('直辖市与特别行政区不在城市边界文件里，景区/镇/台湾城市也没有边界', () => {
    const cityCodes = new Set(cities.flatMap((city) => city.properties.codes ?? []));
    for (const entry of registry.regionOutlines) expect(cityCodes.has(entry.code)).toBe(false);
    for (const entry of registry.unavailable) {
      expect(cityCodes.has(entry.code), `${entry.code} 不应有边界`).toBe(false);
      expect(entry.reason.trim().length).toBeGreaterThan(0);
    }
  });

  it('城市边界的省份归属与底图省界名称一致', () => {
    const provinceNames = new Set(provinces.map((feature) => feature.properties.name ?? ''));
    expect(provinceNames.size).toBe(34);
    for (const city of cities) {
      expect(provinceNames.has(city.properties.province ?? ''), `${city.properties.codes?.[0]} 省份不在底图里`).toBe(
        true,
      );
    }
  });
});

describe('省界底图', () => {
  it('省界覆盖 34 个省级单位，包含台湾、香港与澳门，且不混入南海诸岛小图', () => {
    const names = provinces.map((feature) => feature.properties.name ?? '');
    expect(new Set(names).size).toBe(34);
    expect(names).toContain('台湾省');
    expect(names).toContain('香港特别行政区');
    expect(names).toContain('澳门特别行政区');
    expect(names).not.toContain('');
  });

  it('省界环有效、坐标落在主图范围内', () => {
    for (const province of provinces) {
      expect(['Polygon', 'MultiPolygon']).toContain(province.geometry.type);
      eachRing(province.geometry, (ring) => {
        expect(ring.length).toBeGreaterThanOrEqual(4);
        expect(ring[0]).toEqual(ring[ring.length - 1]);
        for (let i = 1; i < ring.length; i += 1) expect(ring[i]).not.toEqual(ring[i - 1]);
        for (const [lng, lat] of ring) {
          expect(lng).toBeGreaterThanOrEqual(73 - 1);
          expect(lng).toBeLessThanOrEqual(135 + 1);
          expect(lat).toBeGreaterThanOrEqual(18 - 1);
          expect(lat).toBeLessThanOrEqual(54 + 1);
        }
      });
    }
  });
});

describe('边界数据来源与许可', () => {
  it('省界记录为 PDDL 数据并固定到具体 commit', () => {
    const entry = sources.files.find((item) => item.file === 'public/geo/china-provinces.json');
    expect(entry, '省界缺少来源记录').toBeTruthy();
    expect(entry?.license).toMatch(/PDDL|Public Domain/i);
    expect(entry?.url).toContain('/wmgeolab/geoBoundaries/blob/9469f09/');
    expect(entry?.modifications).toMatch(/scripts\/build-china-cities\.mjs/);
    expect(entry?.modifications).toMatch(/并集/);
  });

  it('市界记录为 DataV/高德数据，写明 adcode 对照与坐标系转换', () => {
    const entry = sources.files.find((item) => item.file === 'public/geo/china-cities.json');
    expect(entry, '市界缺少来源记录').toBeTruthy();
    expect(entry?.license).toMatch(/DataV/);
    expect(entry?.license).toMatch(/高德/);
    expect(entry?.url).toMatch(/^https:\/\/geo\.datav\.aliyun\.com\//);
    expect(entry?.modifications).toMatch(/scripts\/build-china-cities\.mjs/);
    expect(entry?.modifications).toMatch(/scripts\/data\/city-boundaries\.json/);
    expect(entry?.modifications).toMatch(/adcode/);
    // 市界不再来自 ADM2，避免与省界条目混为一份数据。
    expect(entry?.url).not.toContain('geoBoundaries');
    // 南海诸岛只用于小图装饰，单独登记，不冒充省界/市界数据。
    const southSea = sources.files.find((item) => item.file === 'public/geo/china-south-sea.json');
    expect(southSea).toBeTruthy();
    expect(southSea?.modifications).toMatch(/仅用于/);
  });
});
