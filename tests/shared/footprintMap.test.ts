import { describe, expect, it } from 'vitest';
import {
  CHINA_MAIN_BOUNDS,
  CHINA_PROVINCE_STROKE,
  DEFAULT_FOOTPRINT_COLORS,
  LEGACY_FOOTPRINT_COLORS,
  LIT_CITY_COLOR,
  PREVIOUS_FOOTPRINT_COLORS,
  WORLD_ROTATION,
  chinaProvinceStroke,
  createChinaProjection,
  createWorldProjection,
  footprintShade,
  migrateFootprintColors,
  normalizeFootprintColors,
  resolveFootprintColors,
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
  it('省界线半透明：清晰可见，但不会抢过城市点位', () => {
    const alpha = alphaOf(CHINA_PROVINCE_STROKE.color);
    expect(alpha).toBeGreaterThan(0.2);
    expect(alpha).toBeLessThan(0.7);
  });

  it('线宽随缩放收窄，但有上下限，全图与放大后都是细线', () => {
    expect(chinaProvinceStroke(1).lineWidth).toBeCloseTo(0.7);
    expect(chinaProvinceStroke(2).lineWidth).toBeCloseTo(0.4);
    expect(chinaProvinceStroke(7).lineWidth).toBe(0.4);
    expect(chinaProvinceStroke(0.2).lineWidth).toBeCloseTo(1.1);
    expect(chinaProvinceStroke(Number.NaN).lineWidth).toBeCloseTo(0.7);
    expect(chinaProvinceStroke(-3).lineWidth).toBeCloseTo(0.7);
  });
});

describe('已点亮城市的标记色', () => {
  it('与暖纸色底图反差明显，且比原来的浅棕色更醒目', () => {
    expect(LIT_CITY_COLOR).toBe('#7d6450');
    const base = footprintShade(DEFAULT_FOOTPRINT_COLORS.unlit, 0, 0.08);
    const distance = colorDistance(LIT_CITY_COLOR, base);
    expect(distance).toBeGreaterThan(180);
    expect(distance).toBeGreaterThan(colorDistance('#b8875a', base));
  });
});

describe('足迹三档配色', () => {
  it('默认配色是一套米色系：暖褐点亮、米色底图、深褐边界线，三档都是不透明实色', () => {
    expect(DEFAULT_FOOTPRINT_COLORS).toEqual({
      lit: '#7d6450',
      unlit: '#ece5d8',
      border: '#57483b',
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

  it('两套旧默认三档整体迁移到新默认，改过任意一档则原样保留', () => {
    for (const legacy of [LEGACY_FOOTPRINT_COLORS, PREVIOUS_FOOTPRINT_COLORS]) {
      expect(resolveFootprintColors(legacy)).toEqual(DEFAULT_FOOTPRINT_COLORS);
      expect(migrateFootprintColors(legacy)).toEqual(DEFAULT_FOOTPRINT_COLORS);
    }

    const custom = { lit: '#123456', unlit: '#abcdef', border: '#654321' };
    expect(resolveFootprintColors(custom)).toEqual(custom);
    expect(migrateFootprintColors(custom)).toBe(custom);

    // 只改了一档：其余两档虽与旧默认相同，也整体保留，不触发迁移。
    for (const legacy of [LEGACY_FOOTPRINT_COLORS, PREVIOUS_FOOTPRINT_COLORS]) {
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
