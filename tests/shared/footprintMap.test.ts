import { describe, expect, it } from 'vitest';
import { CHINA_PROVINCE_STROKE, chinaProvinceStroke } from '../../src/shared/footprintMap.ts';

function alphaOf(color: string): number {
  const match = color.match(/rgba\([^)]*,\s*([0-9.]+)\)/);
  return match ? Number(match[1]) : 1;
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
