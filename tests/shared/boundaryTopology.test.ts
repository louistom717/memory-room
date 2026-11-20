import { readFileSync } from 'node:fs';
import { geoArea, geoPath, type GeoContext } from 'd3-geo';
import type { FeatureCollection, Geometry } from 'geojson';
import polygonClipping from 'polygon-clipping';
import { describe, expect, it } from 'vitest';
import { createChinaProjection, rewindForD3 } from '../../src/shared/footprintMap.ts';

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
    adcode?: string;
    level?: string;
    province?: string;
    provinceAdcode?: string;
    codes?: string[];
    childLevel?: string;
    childCount?: number;
    excludedChildren?: string[];
    license?: string;
    source?: string;
  };
  geometry: AdminGeometry;
}

interface ProvinceEntry {
  adcode: string;
  name: string;
  level: string;
  childLevel: string;
  childCount: number;
  sourceFile: string;
  sourceUrl: string;
  license: string;
  licenseUrl: string;
  status: string;
  excludedChildren?: string[];
  note?: string;
}

const readCollection = (url: URL): AdminFeature[] =>
  (JSON.parse(readFileSync(url, 'utf8')) as { features: AdminFeature[] }).features;

const registry = JSON.parse(
  readFileSync(new URL('../../scripts/data/province-boundaries.json', import.meta.url), 'utf8'),
) as {
  source: { name: string; url: string; license: string; licenseUrl: string };
  boundaryRule: string;
  provinces: ProvinceEntry[];
  knownLimitations: { scope: string; status: string; detail: string }[];
};
const provinces = readCollection(new URL('../../public/geo/china-provinces.json', import.meta.url));
const blocks = readCollection(new URL('../../public/geo/china-prefectures.json', import.meta.url));
const sources = JSON.parse(
  readFileSync(new URL('../../public/geo/SOURCES.json', import.meta.url), 'utf8'),
) as { files: { file: string; license: string; url?: string; modifications?: string }[] };
const cityRegistry = JSON.parse(
  readFileSync(new URL('../../scripts/data/city-boundaries.json', import.meta.url), 'utf8'),
) as {
  cities: { code: string; adcode: string; officialName: string; level: string; province: string; provinceCode: string }[];
  regionOutlines: { code: string }[];
  unavailable: { code: string; reason: string }[];
};

const unit = (geometry: AdminGeometry): MultiPoly =>
  geometry.type === 'Polygon' ? [geometry.coordinates as Poly] : (geometry.coordinates as MultiPoly);

function ringArea(ring: Ring): number {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    sum += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  }
  return sum / 2;
}

function multiArea(multi: MultiPoly): number {
  let total = 0;
  for (const polygon of multi) {
    total += Math.abs(ringArea(polygon[0]));
    for (const hole of polygon.slice(1)) total -= Math.abs(ringArea(hole));
  }
  return total;
}

function eachRing(geometry: AdminGeometry, cb: (ring: Ring) => void): void {
  for (const polygon of unit(geometry)) for (const ring of polygon) cb(ring);
}

function vertexKey(multi: MultiPoly): string {
  const points = new Set<string>();
  for (const polygon of multi) for (const ring of polygon) for (const [lng, lat] of ring) points.add(`${lng},${lat}`);
  return [...points].sort().join('|');
}

function sharedEdgeKey(a: Pair, b: Pair): string {
  const left = `${a[0]},${a[1]}`;
  const right = `${b[0]},${b[1]}`;
  return left < right ? `${left}|${right}` : `${right}|${left}`;
}

/** 统计这一组市块的所有边：成对出现的是内部接缝，只出现奇数次的是外边界。 */
function edgeCounts(units: AdminFeature[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const feature of units) {
    eachRing(feature.geometry, (ring) => {
      for (let i = 1; i < ring.length; i += 1) {
        const key = sharedEdgeKey(ring[i - 1], ring[i]);
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    });
  }
  return counts;
}

const blocksByProvince = new Map<string, AdminFeature[]>();
for (const block of blocks) {
  const key = block.properties.provinceAdcode ?? '';
  const list = blocksByProvince.get(key) ?? [];
  list.push(block);
  blocksByProvince.set(key, list);
}

const blockAdcodes = new Set(blocks.map((block) => block.properties.adcode ?? ''));

describe('逐省数据源登记', () => {
  it('34 个省级单位逐条登记 adcode、官方名称、级别、来源与许可', () => {
    expect(registry.provinces).toHaveLength(34);
    const adcodes = new Set<string>();
    for (const entry of registry.provinces) {
      expect(entry.adcode).toMatch(/^\d{6}$/);
      expect(entry.name.length).toBeGreaterThan(1);
      expect(entry.level).toBe('province');
      expect(entry.childLevel).toMatch(/^(city|district|province)$/);
      expect(entry.childCount).toBeGreaterThan(0);
      expect(entry.sourceFile).toMatch(/^datav-cache\//);
      expect(entry.sourceUrl).toMatch(/^https:\/\/geo\.datav\.aliyun\.com\/areas_v3\/bound\//);
      expect(entry.license).toContain('DataV');
      expect(entry.license).toContain('高德');
      expect(entry.licenseUrl).toMatch(/^https:\/\//);
      expect(entry.status).toMatch(/^(boundary|province-only)$/);
      expect(adcodes.has(entry.adcode)).toBe(false);
      adcodes.add(entry.adcode);
    }
    expect(registry.source.url).toContain('geo.datav.aliyun.com');
    expect(registry.boundaryRule).toContain('共用完全相同的顶点');
  });

  it('台湾省只有省级来源，三沙按已知限制排除并写明原因', () => {
    const taiwan = registry.provinces.find((entry) => entry.adcode === '710000');
    expect(taiwan?.status).toBe('province-only');
    expect(taiwan?.childLevel).toBe('province');
    expect(taiwan?.note).toContain('查不到');
    expect(taiwan?.note).toContain('省级');

    const hainan = registry.provinces.find((entry) => entry.adcode === '460000');
    expect(hainan?.excludedChildren).toEqual(['460300']);
    expect(hainan?.note).toContain('三沙');
    expect(blockAdcodes.has('460300')).toBe(false);

    const limitations = registry.knownLimitations.map((item) => item.detail).join('\n');
    expect(limitations).toContain('查不到');
    expect(limitations).toContain('标记点');
    // 可以写“不做近似或推断”，但不能把这些手段当成补数据的方法。
    expect(limitations).not.toMatch(/用近似|近似补齐|推断补齐|仿造/);
  });
});

describe('省界与市界同源、严丝合缝', () => {
  it('每个省的省界顶点与省内市块并集的边界顶点完全一致（最大偏差 0）', () => {
    expect(provinces.length).toBe(34);
    let compared = 0;
    for (const province of provinces) {
      const entry = registry.provinces.find((item) => item.adcode === province.properties.adcode);
      expect(entry, `${province.properties.name} 没有逐省登记`).toBeTruthy();
      const units = blocksByProvince.get(province.properties.adcode ?? '') ?? [];
      expect(units.length, `${province.properties.name} 市块数不符`).toBe(entry?.childCount ?? -1);

      const counts = edgeCounts(units);
      const outlineVertices = new Set<string>();
      for (const [edge, count] of counts) {
        if (count % 2 === 0) continue;
        for (const vertex of edge.split('|')) outlineVertices.add(vertex);
      }
      const provinceVertices = new Set<string>();
      eachRing(province.geometry, (ring) => ring.forEach((point) => provinceVertices.add(`${point[0]},${point[1]}`)));

      // 顶点集合逐点相等：省界就是由这些市块边界顶点串成的，没有第二套数据。
      expect([...provinceVertices].sort(), `${province.properties.name} 省界与市块边界顶点不同`).toEqual(
        [...outlineVertices].sort(),
      );
      compared += 1;
    }
    expect(compared).toBe(34);
  });

  it('省界与市块并集的对称差面积为 0，合并没有引入新顶点或缝隙', () => {
    for (const province of provinces) {
      const units = blocksByProvince.get(province.properties.adcode ?? '') ?? [];
      const merged = polygonClipping.union(unit(units[0].geometry), ...units.slice(1).map((item) => unit(item.geometry)));
      const mergedGeo: AdminGeometry = merged.length === 1
        ? { type: 'Polygon', coordinates: merged[0] as unknown as Poly }
        : { type: 'MultiPolygon', coordinates: merged as unknown as MultiPoly };
      const outline = unit(province.geometry);
      const area = multiArea(outline);
      expect(area).toBeGreaterThan(0);
      const diffArea = multiArea(polygonClipping.xor(outline, unit(mergedGeo)) as unknown as MultiPoly);
      expect(diffArea / area, `${province.properties.name} 对称差不为 0`).toBeLessThan(1e-9);
    }
  });

  it('市块之间不重叠：面积之和等于并集面积，偏差在测量精度内', () => {
    let worst = 0;
    for (const [adcode, units] of blocksByProvince) {
      const merged = polygonClipping.union(unit(units[0].geometry), ...units.slice(1).map((item) => unit(item.geometry)));
      const unionArea = multiArea(merged as unknown as MultiPoly);
      const sumArea = units.reduce((sum, item) => sum + multiArea(unit(item.geometry)), 0);
      const ratio = Math.abs(sumArea - unionArea) / unionArea;
      worst = Math.max(worst, ratio);
      expect(ratio, `${adcode} 市块重叠或漏缝`).toBeLessThan(1e-6);
    }
    // 记录实测最大偏差：源数据在个别海岸有约 1e-7 量级的重复面，肉眼不可见。
    expect(worst).toBeLessThan(1e-6);
  });

  it('省内每一段只出现一次的市块边都在省界上：没有漏画的缝隙', () => {
    let checked = 0;
    for (const province of provinces) {
      const units = blocksByProvince.get(province.properties.adcode ?? '') ?? [];
      const provinceEdges = new Set(edgeCounts([province]).keys());
      for (const [edge, count] of edgeCounts(units)) {
        if (count !== 1) continue;
        expect(provinceEdges.has(edge), `${province.properties.name} 存在不在省界上的独边`).toBe(true);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(50000);
  });

  it('台湾按省级绘制：唯一的市块就是省级单元，省界与它完全重合', () => {
    const province = provinces.find((item) => item.properties.adcode === '710000');
    const units = blocksByProvince.get('710000') ?? [];
    expect(units).toHaveLength(1);
    expect(units[0].properties.level).toBe('province');
    expect(vertexKey(unit(province!.geometry))).toBe(vertexKey(unit(units[0].geometry)));
  });

  it('全部市块都有省份归属，省界不混入南海诸岛小图', () => {
    expect(blocks).toHaveLength(475);
    expect(blocks.filter((block) => !block.properties.provinceAdcode)).toEqual([]);
    const names = new Set(provinces.map((province) => province.properties.name));
    expect(names.size).toBe(34);
    expect(names).toContain('台湾省');
    expect(names).toContain('香港特别行政区');
    expect(names).not.toContain('');
    for (const block of blocks) {
      expect(block.properties.level).toMatch(/^(city|district|province)$/);
      expect(block.properties.source).toBe('DataV GeoAtlas');
      expect(block.properties.license).toContain('高德');
    }
  });
});

describe('省界几何有效性与 d3 环向', () => {
  it('所有环闭合、无连续重复点、坐标落在主图范围内', () => {
    for (const province of provinces) {
      eachRing(province.geometry, (ring) => {
        expect(ring.length).toBeGreaterThanOrEqual(4);
        expect(ring[0]).toEqual(ring[ring.length - 1]);
        for (let i = 1; i < ring.length; i += 1) expect(ring[i]).not.toEqual(ring[i - 1]);
        for (const [lng, lat] of ring) {
          expect(lng).toBeGreaterThanOrEqual(72);
          expect(lng).toBeLessThanOrEqual(136);
          expect(lat).toBeGreaterThanOrEqual(17);
          expect(lat).toBeLessThanOrEqual(55);
        }
      });
    }
  });

  it('rewind 之后外环顺时针，geoArea 有限，不会铺满画布', () => {
    for (const feature of [...provinces, ...blocks]) {
      const rewound = rewindForD3({ type: 'Feature' as const, properties: {}, geometry: feature.geometry as unknown as Geometry });
      const area = geoArea(rewound);
      expect(area).toBeGreaterThan(0);
      expect(area).toBeLessThan(Math.PI);
      const outer = unit(rewound.geometry as unknown as AdminGeometry)[0][0];
      expect(ringArea(outer)).toBeLessThan(0);
    }
  });

  it('投影后省界与市界都落在画布内', () => {
    const box = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
    const track = (x: number, y: number) => {
      box.minX = Math.min(box.minX, x);
      box.maxX = Math.max(box.maxX, x);
      box.minY = Math.min(box.minY, y);
      box.maxY = Math.max(box.maxY, y);
    };
    const context = {
      beginPath: () => undefined,
      moveTo: track,
      lineTo: track,
      arc: () => undefined,
      closePath: () => undefined,
    } satisfies GeoContext;
    const path = geoPath(createChinaProjection(1000, 640), context);
    const asCollection = (features: AdminFeature[]): FeatureCollection<Geometry> => ({
      type: 'FeatureCollection',
      features: features.map((feature) => ({
        type: 'Feature' as const,
        properties: feature.properties,
        geometry: feature.geometry as unknown as Geometry,
      })),
    });
    path(rewindForD3(asCollection(provinces)));
    path(rewindForD3(asCollection(blocks)));
    expect(box.minX).toBeGreaterThan(-100);
    expect(box.maxX).toBeLessThan(1100);
    expect(box.minY).toBeGreaterThan(-100);
    expect(box.maxY).toBeLessThan(740);
  });
});

describe('应用内城市与市块对齐', () => {
  it('每个可画边界的城市都能在市块或县级补充里找到同源轮廓', () => {
    const blockCodes = new Set<string>();
    for (const block of blocks) for (const code of block.properties.codes ?? []) blockCodes.add(code);
    const supplemental = readCollection(new URL('../../public/geo/china-cities.json', import.meta.url));
    const supplementCodes = new Set(supplemental.flatMap((feature) => feature.properties.codes ?? []));

    for (const city of cityRegistry.cities) {
      expect(
        blockCodes.has(city.code) || supplementCodes.has(city.code),
        `${city.code} 没有任何同源轮廓`,
      ).toBe(true);
    }
    for (const entry of cityRegistry.regionOutlines) {
      expect(blockCodes.has(entry.code)).toBe(false);
      expect(supplementCodes.has(entry.code)).toBe(false);
    }
    for (const entry of cityRegistry.unavailable) {
      expect(blockCodes.has(entry.code), `${entry.code} 不应有边界`).toBe(false);
      expect(supplementCodes.has(entry.code), `${entry.code} 不应有边界`).toBe(false);
      expect(entry.reason.trim().length).toBeGreaterThan(8);
      expect(entry.reason).not.toMatch(/近似|推断|仿造/);
    }
  });
});

describe('边界数据来源与许可', () => {
  it('省界与市界都登记为同一份 DataV 数据，不再引用 geoBoundaries', () => {
    for (const file of ['public/geo/china-provinces.json', 'public/geo/china-prefectures.json']) {
      const entry = sources.files.find((item) => item.file === file);
      expect(entry, `${file} 缺少来源记录`).toBeTruthy();
      expect(entry?.license).toContain('DataV');
      expect(entry?.license).toContain('高德');
      expect(entry?.url).toContain('geo.datav.aliyun.com');
      expect(entry?.url).not.toContain('geoBoundaries');
      expect(entry?.modifications).toContain('scripts/build-china-cities.mjs');
    }
    const provinceEntry = sources.files.find((item) => item.file === 'public/geo/china-provinces.json');
    expect(provinceEntry?.modifications).toContain('scripts/data/province-boundaries.json');
    expect(provinceEntry?.modifications).toContain('省界与市界');
    expect(provinceEntry?.modifications).toContain('台湾');
  });

  it('县级补充边界与南海诸岛小图单独登记，用途写清楚', () => {
    const cityEntry = sources.files.find((item) => item.file === 'public/geo/china-cities.json');
    expect(cityEntry?.modifications).toContain('scripts/data/city-boundaries.json');
    expect(cityEntry?.modifications).toContain('GCJ-02');
    const southSea = sources.files.find((item) => item.file === 'public/geo/china-south-sea.json');
    expect(southSea?.modifications).toContain('不参与省界');
  });
});
