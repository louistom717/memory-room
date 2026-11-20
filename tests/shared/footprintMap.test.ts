import { describe, expect, it } from 'vitest';
import {
  CHINA_MAIN_BOUNDS,
  CHINA_PROVINCE_STROKE,
  DEFAULT_FOOTPRINT_COLORS,
  LIT_CITY_COLOR,
  WORLD_ROTATION,
  chinaProvinceStroke,
  createChinaProjection,
  createWorldProjection,
  footprintAlpha,
  footprintLitFill,
  footprintLitStroke,
  footprintShade,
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

describe('中国地图省界薄雾', () => {
  it('省界线半透明：既不会被雾完全遮住，也不会抢过城市点位', () => {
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
  it('与米灰底图反差明显，且比原来的浅棕色更醒目', () => {
    expect(LIT_CITY_COLOR).toBe('#2f6f63');
    const base = '#dcd9d0';
    const distance = colorDistance(LIT_CITY_COLOR, base);
    expect(distance).toBeGreaterThan(200);
    expect(distance).toBeGreaterThan(colorDistance('#b8875a', base));
  });
});

describe('足迹配色', () => {
  it('默认两色与既有视觉一致：米灰底色 + 深青绿点亮', () => {
    expect(DEFAULT_FOOTPRINT_COLORS).toEqual({ unlit: '#e7e6e0', lit: LIT_CITY_COLOR });
    expect(resolveFootprintColors(null)).toEqual(DEFAULT_FOOTPRINT_COLORS);
    expect(resolveFootprintColors('nope')).toEqual(DEFAULT_FOOTPRINT_COLORS);
  });

  it('只接受两个合法的 #rrggbb，非法值不会被保存', () => {
    expect(normalizeFootprintColors({ unlit: '#123abc', lit: '#ABCDEF' })).toEqual({
      unlit: '#123abc',
      lit: '#abcdef',
    });
    expect(normalizeFootprintColors({ unlit: '#123abc' })).toBeNull();
    expect(normalizeFootprintColors({ unlit: 'red', lit: '#ffffff' })).toBeNull();
    expect(normalizeFootprintColors({ unlit: '#ffffff', lit: 'rgb(0,0,0)' })).toBeNull();
    // 3 位缩写按既有规则展开
    expect(normalizeFootprintColors({ unlit: '#fff', lit: '#123' })).toEqual({
      unlit: '#ffffff',
      lit: '#112233',
    });
  });

  it('派生海面/陆地与雾层颜色，保持同色系', () => {
    expect(footprintShade('#808080', 255, 0.5)).toBe('#c0c0c0');
    expect(footprintShade('#808080', 0, 0.5)).toBe('#404040');
    expect(footprintAlpha('#2f6f63', 0.3)).toBe('rgba(47, 111, 99, 0.3)');
    // 越界比例会被夹到 0～1，避免生成非法颜色
    expect(footprintShade('#000000', 255, 5)).toBe('#ffffff');
    expect(footprintAlpha('#000000', -1)).toBe('rgba(0, 0, 0, 0)');
  });

  it('两色完全独立：已点亮填充/描边只由已点亮色派生，背景色怎么变都不受影响', () => {
    const lit = '#8c5a3c';
    const fill = footprintLitFill(lit);
    const stroke = footprintLitStroke(lit);
    // 不透明色，不会透出「未点亮」底色
    expect(fill).toMatch(/^#[0-9a-f]{6}$/);
    expect(stroke).toMatch(/^#[0-9a-f]{6}$/);
    // 同一已点亮色重复计算结果固定；换已点亮色才变化
    expect(footprintLitFill(lit)).toBe(fill);
    expect(footprintLitStroke(lit)).toBe(stroke);
    expect(footprintLitFill('#2f6f63')).not.toBe(fill);
    expect(footprintLitStroke('#2f6f63')).not.toBe(stroke);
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
