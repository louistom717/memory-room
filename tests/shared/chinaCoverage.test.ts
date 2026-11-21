import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import { REGION_PROVINCE_BY_CODE } from '../../src/shared/cityBoundary.ts';

interface BlockProperties {
  adcode: string;
  name: string;
  level: 'city' | 'district' | 'province';
  province: string;
  provinceAdcode: string;
  codes: string[];
  source: string;
  license: string;
}

interface Registry {
  provinces: {
    adcode: string;
    name: string;
    childCount: number;
    childLevel: string;
    status: string;
    sourceFile: string;
    sourceUrl: string;
    excludedChildren?: string[];
  }[];
  knownLimitations: { scope: string; status: string; detail: string }[];
}

interface CityRegistry {
  bounds: { cityBoundaries: number; provinceOutlines: number; markerOnly: number };
  cities: { code: string; adcode: string; officialName: string; status: string }[];
  regionOutlines: { code: string; status: string }[];
  unavailable: { code: string; reason: string; status: string }[];
}

interface Sources {
  coverage: {
    provinceUnits: number;
    blocks: number;
    levels: Record<string, number>;
    prefectureLevel: { officialTotal: number; inMainMap: number; insetOnly: number };
    appCities: { total: number; cityBoundaries: number; provinceOutlines: number; markerOnly: number };
    insetOnly: { adcode: string; name: string }[];
    markerOnly: { code: string; name: string; reason: string }[];
  };
  notes: string[];
}

const readJson = <T>(relative: string): T =>
  JSON.parse(readFileSync(new URL(`../../${relative}`, import.meta.url), 'utf8')) as T;

const registry = readJson<Registry>('scripts/data/province-boundaries.json');
const cityRegistry = readJson<CityRegistry>('scripts/data/city-boundaries.json');
const sources = readJson<Sources>('public/geo/SOURCES.json');
const prefectures = readJson<FeatureCollection<Geometry, BlockProperties>>('public/geo/china-prefectures.json');
const provinces = readJson<FeatureCollection<Geometry, { name: string; adcode: string }>>(
  'public/geo/china-provinces.json',
);
const supplemental = readJson<FeatureCollection<Geometry, { adcode: string; level: string }>>(
  'public/geo/china-cities.json',
);
const southSea = readJson<FeatureCollection<Geometry, { adcode: string; kind: string }>>(
  'public/geo/china-south-sea.json',
);
const cities = readJson<{ code: string; nameZh: string; country: string; lng: number; lat: number }[]>(
  'public/cities/cities.json',
);

const provinceByName = new Map(registry.provinces.map((entry) => [entry.name, entry]));
const appChinaCities = cities.filter((city) => city.country === '中国');

describe('全国地级行政区市界覆盖', () => {
  it('34 个省级单位逐省登记，原始缓存齐全，可离线复现', () => {
    expect(registry.provinces).toHaveLength(34);
    expect(new Set(registry.provinces.map((entry) => entry.adcode)).size).toBe(34);
    for (const entry of registry.provinces) {
      expect(entry.adcode).toMatch(/^\d{6}$/);
      expect(entry.sourceUrl).toContain('geo.datav.aliyun.com');
      // sourceFile 指向仓库内缓存，--offline 重跑时只读这些文件。
      expect(existsSync(new URL(`../../scripts/data/${entry.sourceFile}`, import.meta.url))).toBe(true);
      expect(entry.childCount).toBeGreaterThan(0);
      expect(['boundary', 'province-only']).toContain(entry.status);
    }
  });

  it('475 个市块全部来自官方 adcode：编码唯一、级别/省份/来源/许可齐全', () => {
    expect(prefectures.features).toHaveLength(475);
    const adcodes = new Set<string>();
    for (const feature of prefectures.features) {
      const props = feature.properties;
      expect(props.adcode).toMatch(/^\d{6}$/);
      expect(adcodes.has(props.adcode), `${props.adcode} 重复`).toBe(false);
      adcodes.add(props.adcode);
      expect(['city', 'district', 'province']).toContain(props.level);
      const province = provinceByName.get(props.province);
      expect(province, `${props.name} 的省份未登记`).toBeTruthy();
      expect(props.provinceAdcode).toBe(province?.adcode);
      expect(props.source).toBe('DataV GeoAtlas');
      expect(props.license).toContain('高德');
      // 官方名称由 DataV 提供，未做名称近似或质心推断。
      expect(props.name.length).toBeGreaterThan(0);
      expect(feature.geometry.type).toMatch(/^(Polygon|MultiPolygon)$/);
    }
  });

  it('地级行政区 333 个：主图市界 332 个，三沙市按官方岛礁小图呈现', () => {
    const inMainMap = prefectures.features.filter(
      (feature) => feature.properties.level === 'city' && /00$/.test(feature.properties.adcode),
    );
    expect(inMainMap).toHaveLength(332);
    // 332 个主图地级行政区全部有且仅有一个可选城市编码，点亮才能落到正确市块。
    expect(inMainMap.every((feature) => feature.properties.codes?.length === 1)).toBe(true);
    // 三沙（460300）是唯一被排除主图市界的地级行政区，且必须在小图里出现。
    const sansha = prefectures.features.find((feature) => feature.properties.adcode === '460300');
    expect(sansha).toBeUndefined();
    const island = southSea.features.find((feature) => feature.properties.adcode === '460300');
    expect(island?.properties.kind).toBe('islands');
    expect(sources.coverage.prefectureLevel).toEqual({
      officialTotal: 333,
      inMainMap: 332,
      insetOnly: 1,
    });
    expect(sources.coverage.insetOnly).toEqual([{ adcode: '460300', name: '三沙市' }]);
  });

  it('省界由同一批市块合并：34 个省级轮廓与登记名称一一对应', () => {
    expect(provinces.features).toHaveLength(34);
    for (const feature of provinces.features) {
      const entry = provinceByName.get(feature.properties.name);
      expect(entry, `${feature.properties.name} 未登记`).toBeTruthy();
      expect(feature.properties.adcode).toBe(entry?.adcode);
      expect(feature.geometry.type).toMatch(/^(Polygon|MultiPolygon)$/);
    }
    expect(new Set(provinces.features.map((feature) => feature.properties.name)).size).toBe(34);
  });

  it('应用内中国城市 371 个：352 个市界 + 6 个省级轮廓 + 13 个仅标记点', () => {
    expect(appChinaCities).toHaveLength(371);
    expect(cityRegistry.bounds).toEqual({ cityBoundaries: 352, provinceOutlines: 6, markerOnly: 13 });
    expect(cityRegistry.cities).toHaveLength(352);
    expect(cityRegistry.regionOutlines).toHaveLength(6);
    expect(cityRegistry.unavailable).toHaveLength(13);

    const appCodes = appChinaCities.map((city) => city.code);
    const accounted = [
      ...cityRegistry.cities.map((entry) => entry.code),
      ...cityRegistry.regionOutlines.map((entry) => entry.code),
      ...cityRegistry.unavailable.map((entry) => entry.code),
    ];
    expect(accounted.sort()).toEqual(appCodes.slice().sort());
    expect(new Set(accounted).size).toBe(accounted.length);

    // 352 个市界逐一落在同 adcode 的市块或县级补充边界上。
    const blockByAdcode = new Map(prefectures.features.map((feature) => [feature.properties.adcode, feature]));
    const supplementalByAdcode = new Map(
      supplemental.features.map((feature) => [feature.properties.adcode, feature]),
    );
    for (const entry of cityRegistry.cities) {
      const feature = blockByAdcode.get(entry.adcode) ?? supplementalByAdcode.get(entry.adcode);
      expect(feature, `${entry.code} 缺少 ${entry.adcode} 的同源边界`).toBeTruthy();
      expect(entry.status).toBe('boundary');
    }
    // 6 个直辖市/特别行政区复用省级轮廓。
    expect(cityRegistry.regionOutlines.map((entry) => entry.code).sort()).toEqual(
      Object.keys(REGION_PROVINCE_BY_CODE).sort(),
    );
    expect(new Set(cityRegistry.regionOutlines.map((entry) => entry.code)).size).toBe(6);
  });

  it('仅点标记的城市保留坐标与原因，台湾与三沙写明查不到/不画', () => {
    for (const entry of cityRegistry.unavailable) {
      expect(entry.status).toBe('marker-only');
      expect(entry.reason.trim().length).toBeGreaterThan(8);
      const city = appChinaCities.find((item) => item.code === entry.code);
      expect(city, `${entry.code} 应保留标记点`).toBeTruthy();
      expect(Number.isFinite(city?.lng)).toBe(true);
      expect(Number.isFinite(city?.lat)).toBe(true);
    }
    for (const code of ['CN-TAIPEI', 'CN-KAOHSIUNG', 'CN-TAICHUNG', 'CN-TAINAN', 'CN-HUALIEN', 'CN-KENTING']) {
      expect(cityRegistry.unavailable.find((entry) => entry.code === code)?.reason).toContain('查不到');
    }
    const sansha = cityRegistry.unavailable.find((entry) => entry.code === 'CN-SANSHA');
    expect(sansha?.reason).toContain('南海诸岛');
    expect(registry.knownLimitations.map((item) => item.scope).join(' ')).toMatch(/台湾/);
    expect(registry.knownLimitations.map((item) => item.scope).join(' ')).toMatch(/三沙/);
  });
});

describe('来源说明与统计', () => {
  it('SOURCES.json 的覆盖统计与实际数据一致', () => {
    expect(sources.coverage.provinceUnits).toBe(provinces.features.length);
    expect(sources.coverage.blocks).toBe(prefectures.features.length);
    expect(sources.coverage.levels).toEqual({ city: 362, district: 112, province: 1 });
    expect(sources.coverage.appCities).toEqual({
      total: appChinaCities.length,
      cityBoundaries: cityRegistry.bounds.cityBoundaries,
      provinceOutlines: cityRegistry.bounds.provinceOutlines,
      markerOnly: cityRegistry.bounds.markerOnly,
    });
    expect(sources.coverage.markerOnly.map((entry) => entry.code).sort()).toEqual(
      cityRegistry.unavailable.map((entry) => entry.code).sort(),
    );
    for (const entry of sources.coverage.markerOnly) {
      expect(entry.reason.trim().length).toBeGreaterThan(8);
    }
    expect(sources.notes.join('\n')).toContain('不做 Douglas–Peucker 抽稀');
  });

  it('来源说明写明官方 adcode、GCJ-02→WGS84、6 位小数与不伪造边界', () => {
    const text = sources.notes.join('\n');
    expect(text).toContain('adcode');
    expect(text).toContain('GCJ-02');
    expect(text).toContain('WGS84');
    expect(text).toContain('6 位小数');
    expect(text).toContain('名称');
    expect(text).toContain('质心');
    expect(text).toContain('台湾');
    expect(text).toContain('三沙');
    expect(text).toMatch(/只保留可点亮标记点|仅保留可点亮标记点/);
    expect(text).toContain('不伪造边界');
    expect(text).toContain('不做 Douglas–Peucker 抽稀');
  });

  it('县级补充边界只补齐不在地级市分区里的目的地', () => {
    expect(supplemental.features).toHaveLength(20);
    const blockAdcodes = new Set(prefectures.features.map((feature) => feature.properties.adcode));
    for (const feature of supplemental.features as Feature<Geometry, { adcode: string; level: string }>[]) {
      expect(feature.properties.adcode).toMatch(/^\d{6}$/);
      expect(feature.properties.level).toBe('district');
      expect(blockAdcodes.has(feature.properties.adcode)).toBe(false);
    }
  });
});
