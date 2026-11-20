import { readFileSync } from 'node:fs';
import { geoArea, geoBounds, geoPath, type GeoContext } from 'd3-geo';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import { describe, expect, it } from 'vitest';
import {
  BEIGE_FOOTPRINT_COLORS,
  CHINA_CITY_STROKE,
  CHINA_MAIN_BOUNDS,
  CHINA_PROVINCE_STROKE,
  CHINA_SOUTH_SEA_BOUNDS,
  DEFAULT_FOOTPRINT_COLORS,
  LEGACY_FOOTPRINT_COLORS,
  LIT_CITY_COLOR,
  PREVIOUS_FOOTPRINT_COLORS,
  WORLD_ROTATION,
  chinaCityStroke,
  chinaProvinceStroke,
  chinaSouthSeaFrame,
  createChinaProjection,
  createWorldProjection,
  footprintShade,
  migrateFootprintColors,
  normalizeFootprintColors,
  resolveCityLitColor,
  resolveFootprintColors,
  rewindForD3,
} from '../../src/shared/footprintMap.ts';

function alphaOf(color: string): number {
  const match = color.match(/rgba\([^)]*,\s*([0-9.]+)\)/);
  return match ? Number(match[1]) : 1;
}

function rgbOf(hex: string): [number, number, number] {
  const int = Number.parseInt(hex.replace('#', ''), 16);
  return [(int >> 16) & 255, (int >> 8) & 255, int & 255];
}

function colorDistance(a: string, b: string): number {
  const [ar, ag, ab] = rgbOf(a);
  const [br, bg, bb] = rgbOf(b);
  return Math.hypot(ar - br, ag - bg, ab - bb);
}

describe('中国地图省界', () => {
  it('颜色完全由「边界线」传入，不内置写死颜色', () => {
    expect(CHINA_PROVINCE_STROKE).not.toHaveProperty('color');
    expect(chinaProvinceStroke(1, '#123456').color).toBe('#123456');
    expect(chinaProvinceStroke(3, '#abcdef').color).toBe('#abcdef');
  });

  it('线宽随缩放收窄，但有上下限，全图与放大后都比市界更粗', () => {
    expect(chinaProvinceStroke(1, '#000').lineWidth).toBeCloseTo(1);
    expect(chinaProvinceStroke(2, '#000').lineWidth).toBeCloseTo(0.55);
    expect(chinaProvinceStroke(7, '#000').lineWidth).toBe(0.55);
    expect(chinaProvinceStroke(0.2, '#000').lineWidth).toBeCloseTo(1.35);
    expect(chinaProvinceStroke(Number.NaN, '#000').lineWidth).toBeCloseTo(1);
    expect(chinaProvinceStroke(-3, '#000').lineWidth).toBeCloseTo(1);
  });
});

describe('中国地图市界分层', () => {
  it('已点亮城市比未点亮区域更浓、更粗，颜色仍是同一档「边界线」', () => {
    const lit = chinaCityStroke(1, true);
    const unlit = chinaCityStroke(1, false);
    expect(lit.alpha).toBe(1);
    expect(unlit.alpha).toBe(CHINA_CITY_STROKE.unlitAlpha);
    expect(unlit.alpha).toBeLessThan(lit.alpha);
    expect(lit.lineWidth).toBeGreaterThan(unlit.lineWidth);
    expect(CHINA_CITY_STROKE).not.toHaveProperty('color');
  });

  it('线宽随缩放收敛，深度放大后两层仍保持粗细差', () => {
    expect(chinaCityStroke(1, true).lineWidth).toBeCloseTo(0.9);
    expect(chinaCityStroke(1, false).lineWidth).toBeCloseTo(0.34);
    expect(chinaCityStroke(7, true).lineWidth).toBeCloseTo(0.45);
    expect(chinaCityStroke(7, false).lineWidth).toBeCloseTo(0.18);
    expect(chinaCityStroke(7, true).lineWidth).toBeGreaterThan(chinaCityStroke(7, false).lineWidth);
    expect(chinaCityStroke(0.2, true).lineWidth).toBeCloseTo(1.2);
    expect(chinaCityStroke(0.2, false).lineWidth).toBeCloseTo(0.4);
    expect(chinaCityStroke(Number.NaN, true).lineWidth).toBeCloseTo(0.9);
  });

  it('省界始终比已点亮市界更粗，未点亮市界最细', () => {
    for (const scale of [0.9, 1, 2, 7]) {
      const province = chinaProvinceStroke(scale, '#000').lineWidth;
      const lit = chinaCityStroke(scale, true).lineWidth;
      const unlit = chinaCityStroke(scale, false).lineWidth;
      expect(province).toBeGreaterThanOrEqual(lit);
      expect(lit).toBeGreaterThan(unlit);
    }
  });
});

describe('已点亮城市的标记色', () => {
  it('单城自定义色覆盖全局「已点亮」，未设置或非法值回退全局', () => {
    const lit = DEFAULT_FOOTPRINT_COLORS.lit;
    expect(resolveCityLitColor('#A1B2C3', lit)).toBe('#a1b2c3');
    expect(resolveCityLitColor('  #00ff88  ', lit)).toBe('#00ff88');
    for (const value of [null, undefined, '', 'red', '#fff', '#12345', '#1234567', '#gggggg']) {
      expect(resolveCityLitColor(value, lit)).toBe(lit);
    }
  });

  it('比青蓝底图更深，区域填充与标记点都能一眼分辨', () => {
    expect(LIT_CITY_COLOR).toBe('#0f2f45');
    const land = footprintShade(DEFAULT_FOOTPRINT_COLORS.unlit, 0, 0.08);
    expect(colorDistance(LIT_CITY_COLOR, land)).toBeGreaterThan(120);
    // 点亮色比陆地更暗，浅色细线与白色标记外圈都能压在上面。
    const [lr, lg, lb] = rgbOf(LIT_CITY_COLOR);
    const [r, g, b] = rgbOf(land);
    expect(lr + lg + lb).toBeLessThan(r + g + b);
  });
});

describe('足迹三档配色', () => {
  it('默认配色是一套蓝色系：深海蓝点亮、青蓝底图、浅雾蓝边界线，三档都是不透明实色', () => {
    expect(DEFAULT_FOOTPRINT_COLORS).toEqual({
      lit: '#0f2f45',
      unlit: '#4a8fa6',
      border: '#a9cfd9',
    });
    expect(DEFAULT_FOOTPRINT_COLORS.lit).toBe(LIT_CITY_COLOR);
    // 三档全部是 #rrggbb 实色，不靠透明度叠底，改任一档都不会改变另外两档的最终像素。
    for (const value of Object.values(DEFAULT_FOOTPRINT_COLORS)) {
      expect(value).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(alphaOf(DEFAULT_FOOTPRINT_COLORS.lit)).toBe(1);
    expect(alphaOf(DEFAULT_FOOTPRINT_COLORS.border)).toBe(1);
    expect(resolveFootprintColors(null)).toEqual(DEFAULT_FOOTPRINT_COLORS);
    expect(resolveFootprintColors('nope')).toEqual(DEFAULT_FOOTPRINT_COLORS);
    // 旧数据只有两档颜色时，缺失的边界线回退默认值，不影响启动。
    expect(resolveFootprintColors({ unlit: '#101010', lit: '#eeeeee' })).toEqual({
      lit: '#eeeeee',
      unlit: '#101010',
      border: DEFAULT_FOOTPRINT_COLORS.border,
    });
  });

  it('三套旧默认三档整体迁移到新默认，改过任意一档则原样保留', () => {
    const legacySets = [LEGACY_FOOTPRINT_COLORS, PREVIOUS_FOOTPRINT_COLORS, BEIGE_FOOTPRINT_COLORS];
    for (const legacy of legacySets) {
      expect(resolveFootprintColors(legacy)).toEqual(DEFAULT_FOOTPRINT_COLORS);
      expect(migrateFootprintColors(legacy)).toEqual(DEFAULT_FOOTPRINT_COLORS);
    }

    const custom = { lit: '#123456', unlit: '#abcdef', border: '#654321' };
    expect(resolveFootprintColors(custom)).toEqual(custom);
    expect(migrateFootprintColors(custom)).toBe(custom);

    // 只改了一档：其余两档虽与旧默认相同，也整体保留，不触发迁移。
    for (const legacy of legacySets) {
      const partiallyCustom = { ...legacy, unlit: '#d8d2c4' };
      expect(resolveFootprintColors(partiallyCustom)).toEqual(partiallyCustom);
      expect(migrateFootprintColors(partiallyCustom)).toBe(partiallyCustom);
    }

    expect(migrateFootprintColors(null)).toBeNull();
    expect(migrateFootprintColors(undefined)).toBeUndefined();
  });

  it('三档颜色各自校验、互不派生；任一非法或缺失都不保存', () => {
    expect(
      normalizeFootprintColors({ lit: '#ABCDEF', unlit: '#123456', border: '#FEDCBA' }),
    ).toEqual({ lit: '#abcdef', unlit: '#123456', border: '#fedcba' });
    expect(normalizeFootprintColors({ lit: '#123456', unlit: '#abcdef' })).toBeNull();
    expect(normalizeFootprintColors({ lit: '#123456', unlit: '#abcdef', border: 'red' })).toBeNull();
    expect(normalizeFootprintColors({ lit: 'red', unlit: '#abcdef', border: '#123456' })).toBeNull();
    // 3 位缩写按既有规则展开。
    expect(normalizeFootprintColors({ lit: '#fff', unlit: '#123', border: '#0f0' })).toEqual({
      lit: '#ffffff',
      unlit: '#112233',
      border: '#00ff00',
    });
  });

  it('海面与陆地只从未点亮色派生，点亮与边界不参与底图', () => {
    expect(footprintShade('#808080', 255, 0.5)).toBe('#c0c0c0');
    expect(footprintShade('#808080', 0, 0.5)).toBe('#404040');
    // 越界比例会被夹到 0～1，避免生成非法颜色。
    expect(footprintShade('#000000', 255, 5)).toBe('#ffffff');
    expect(footprintShade('#ffffff', 0, -1)).toBe('#ffffff');
    // 点亮色与底图派生色不同，不会因为底图变化被“叠”成另一种颜色。
    const land = footprintShade(DEFAULT_FOOTPRINT_COLORS.unlit, 0, 0.08);
    expect(DEFAULT_FOOTPRINT_COLORS.lit).not.toBe(land);
    expect(DEFAULT_FOOTPRINT_COLORS.border).not.toBe(land);
  });
});

describe('足迹地图位置', () => {
  it('世界地图以太平洋为中心：180° 经线居中，亚洲在左、美洲在右', () => {
    const width = 1000;
    const height = 500;
    const world = createWorldProjection(width, height);
    const center = world([180, 0]);
    expect(center).not.toBeNull();
    expect(center?.[0]).toBeCloseTo(width / 2, 0);
    expect(center?.[1]).toBeCloseTo(height / 2, 0);

    const asia = world([100, 0]);
    const america = world([-120, 0]);
    expect(asia?.[0]).toBeLessThan(center?.[0] ?? 0);
    expect(america?.[0]).toBeGreaterThan(center?.[0] ?? 0);
    expect(WORLD_ROTATION).toEqual([-180, 0]);
  });

  it('中国地图按官方主图范围取景：海南与台湾都在主图内，主图上下缘就是 54°N 与 18°N', () => {
    const width = 1000;
    const height = 640;
    const china = createChinaProjection(width, height);
    expect(CHINA_MAIN_BOUNDS).toEqual({ west: 73, east: 135, south: 18, north: 54 });

    const beijing = china([116.4, 39.9]);
    const hainan = china([109.7, 19.2]);
    const taiwan = china([121.0, 23.7]);
    for (const point of [beijing, hainan, taiwan]) {
      expect(point).not.toBeNull();
      expect(point?.[0]).toBeGreaterThanOrEqual(0);
      expect(point?.[0]).toBeLessThanOrEqual(width);
      expect(point?.[1]).toBeGreaterThanOrEqual(0);
      expect(point?.[1]).toBeLessThanOrEqual(height);
    }

    // 主图上下留白一致：官方范围的北缘贴着上边距，南缘贴着下边距
    const northWest = china([73, CHINA_MAIN_BOUNDS.north]);
    const southWest = china([73, CHINA_MAIN_BOUNDS.south]);
    expect(northWest?.[1]).toBeCloseTo(30, 0);
    expect(southWest?.[1]).toBeCloseTo(height - 30, 0);

    // 东西居中，经度越大越靠右
    const west = china([73, 30]);
    const east = china([135, 30]);
    expect((west?.[0] ?? 0) + (east?.[0] ?? 0)).toBeCloseTo(width, 0);
    expect(east?.[0] ?? 0).toBeGreaterThan(west?.[0] ?? 0);
  });
});

function readGeo(file: string): FeatureCollection<Geometry> {
  return JSON.parse(
    readFileSync(new URL(`../../public/geo/${file}`, import.meta.url), 'utf8'),
  ) as FeatureCollection<Geometry>;
}

/** 用中国主图投影把轮廓跑一遍，收集投影后的像素范围。 */
function projectedBounds(object: Feature<Geometry> | FeatureCollection<Geometry>) {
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
  geoPath(createChinaProjection(1000, 640), context)(object);
  return box;
}

describe('中国边界环向（d3 球面约定）', () => {
  it('省份与城市轮廓经 rewind 后各自只覆盖有限面积，不再被当成“全球减去该区域”', () => {
    for (const file of ['china-provinces.json', 'china-prefectures.json', 'china-cities.json']) {
      const raw = readGeo(file);
      const rewound = rewindForD3(raw);
      expect(rewound.features.length).toBe(raw.features.length);
      for (const feature of rewound.features) {
        const area = geoArea(feature);
        expect(area).toBeGreaterThan(0);
        expect(area).toBeLessThan(Math.PI);
      }
    }
  });

  it('投影后的中国轮廓落在画布范围内，整幅画布不会被子午线补片铺满', () => {
    const china = rewindForD3(readGeo('china-provinces.json'));
    const box = projectedBounds(china);
    expect(box.minX).toBeGreaterThan(-100);
    expect(box.maxX).toBeLessThan(1100);
    expect(box.minY).toBeGreaterThan(-100);
    expect(box.maxY).toBeLessThan(740);
    // 市块与县级补充同样必须落在主图内，否则点亮填充会盖住整块画布。
    const prefectures = rewindForD3(readGeo('china-prefectures.json'));
    const prefectureBox = projectedBounds(prefectures);
    expect(prefectureBox.minX).toBeGreaterThan(-100);
    expect(prefectureBox.maxX).toBeLessThan(1100);
    expect(prefectureBox.minY).toBeGreaterThan(-100);
    expect(prefectureBox.maxY).toBeLessThan(740);
    const cities = rewindForD3(readGeo('china-cities.json'));
    const cityBox = projectedBounds(cities);
    expect(cityBox.minX).toBeGreaterThan(-100);
    expect(cityBox.maxX).toBeLessThan(1100);
    expect(cityBox.minY).toBeGreaterThan(-100);
    expect(cityBox.maxY).toBeLessThan(740);
  });

  it('rewind 幂等，且返回新对象、不改动原始数据', () => {
    const raw = readGeo('china-provinces.json');
    const once = rewindForD3(raw);
    const twice = rewindForD3(once);
    expect(twice.features[0].geometry).toEqual(once.features[0].geometry);
    expect(once.features[0].geometry).not.toBe(raw.features[0].geometry);
  });
});

describe('南海诸岛与海上国境线', () => {
  const southSea = JSON.parse(
    readFileSync(new URL('../../public/geo/china-south-sea.json', import.meta.url), 'utf8'),
  ) as FeatureCollection<Geometry>;
  const sources = JSON.parse(
    readFileSync(new URL('../../public/geo/SOURCES.json', import.meta.url), 'utf8'),
  ) as { files: { file: string; title: string; source: string; modifications?: string }[] };

  const pointsOf = (geometry: Geometry): number[][] => {
    if (geometry.type === 'GeometryCollection') {
      return geometry.geometries.flatMap((child) => pointsOf(child));
    }
    const points: number[][] = [];
    const walk = (value: unknown) => {
      if (Array.isArray(value) && typeof value[0] === 'number') points.push(value as number[]);
      else if (Array.isArray(value)) value.forEach(walk);
    };
    walk(geometry.coordinates);
    return points;
  };
  const polygonsOf = (geometry: Geometry): number =>
    geometry.type === 'MultiPolygon' ? geometry.coordinates.length : 1;
  const boundsOf = (geometry: Geometry) => {
    const box = { west: Infinity, east: -Infinity, south: Infinity, north: -Infinity };
    for (const [lng, lat] of pointsOf(geometry)) {
      box.west = Math.min(box.west, lng);
      box.east = Math.max(box.east, lng);
      box.south = Math.min(box.south, lat);
      box.north = Math.max(box.north, lat);
    }
    return box;
  };
  const islands = southSea.features.find((feature) => feature.properties?.kind === 'islands');
  const maritime = southSea.features.find(
    (feature) => feature.properties?.kind === 'maritime-boundary',
  );

  it('岛礁与海上国境线同源登记，分别标注 kind 与官方 adcode', () => {
    expect(southSea.type).toBe('FeatureCollection');
    expect(southSea.features).toHaveLength(2);
    expect(islands?.properties?.adcode).toBe('460300');
    expect(islands?.properties?.source).toBe('DataV GeoAtlas');
    expect(maritime?.properties?.adcode).toBe('100000_JD');
    expect(maritime?.properties?.source).toBe('DataV GeoAtlas');
    for (const feature of southSea.features) {
      expect(pointsOf(feature.geometry).length).toBeGreaterThan(0);
    }
  });

  it('岛礁是真实岛块轮廓，海上国境线至少九段，且都在小图取景范围内', () => {
    expect(islands).toBeDefined();
    expect(maritime).toBeDefined();
    expect(polygonsOf(islands!.geometry)).toBeGreaterThanOrEqual(100);
    expect(polygonsOf(maritime!.geometry)).toBeGreaterThanOrEqual(9);

    const box = boundsOf({
      type: 'GeometryCollection',
      geometries: [islands!.geometry, maritime!.geometry],
    } as Geometry);
    expect(box.west).toBeGreaterThanOrEqual(CHINA_SOUTH_SEA_BOUNDS.west);
    expect(box.east).toBeLessThanOrEqual(CHINA_SOUTH_SEA_BOUNDS.east);
    expect(box.south).toBeGreaterThanOrEqual(CHINA_SOUTH_SEA_BOUNDS.south);
    expect(box.north).toBeLessThanOrEqual(CHINA_SOUTH_SEA_BOUNDS.north);
    // 最南端与最东端的线段都在范围之内，小图不会被裁掉。
    expect(box.south).toBeLessThan(4);
    expect(box.north).toBeGreaterThan(24);
    expect(box.east).toBeGreaterThan(122);
  });

  it('小图取景框按 d3 顺时针书写，不会被理解成“全球减去该区域”', () => {
    const frame = chinaSouthSeaFrame();
    const area = geoArea(frame);
    // 面积接近南海范围本身（约 0.115 球面度），而不是全球减去它（约 12.45）。
    expect(area).toBeGreaterThan(0.1);
    expect(area).toBeLessThan(0.2);
    const box = geoBounds(frame);
    expect(box[0][0]).toBeCloseTo(CHINA_SOUTH_SEA_BOUNDS.west, 1);
    expect(box[0][1]).toBeLessThan(CHINA_SOUTH_SEA_BOUNDS.south + 0.1);
    expect(box[1][0]).toBeCloseTo(CHINA_SOUTH_SEA_BOUNDS.east, 1);
  });

  it('SOURCES.json 登记来源、坐标换算与取不到的部分，不参与省市边界', () => {
    const entry = sources.files.find((item) => item.file === 'public/geo/china-south-sea.json');
    expect(entry).toBeDefined();
    expect(entry!.title).toContain('maritime');
    expect(entry!.source).toContain('460300');
    expect(entry!.source).toContain('100000_JD');
    expect(entry!.modifications).toContain('GCJ-02');
    expect(entry!.modifications).toContain('WGS84');
    expect(entry!.modifications).toContain('不参与省界');
    expect(entry!.modifications).toContain('不补画');
  });
});
