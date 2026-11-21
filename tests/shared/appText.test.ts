import { describe, expect, it } from 'vitest';
import {
  DEFAULT_APP_TEXT_SCALE,
  MAX_APP_TEXT_SCALE,
  MIN_APP_TEXT_SCALE,
  appTextScaleFactor,
  parseAppTextScale,
} from '../../src/shared/appText.ts';

describe('界面文字大小：默认、区间与倍率', () => {
  it('默认 50%，可调区间为 25%–300%', () => {
    expect(DEFAULT_APP_TEXT_SCALE).toBe(50);
    expect(MIN_APP_TEXT_SCALE).toBe(25);
    expect(MAX_APP_TEXT_SCALE).toBe(300);
  });

  it('缺失或损坏时回到 50%，越界值被夹紧', () => {
    expect(parseAppTextScale(null)).toBe(50);
    expect(parseAppTextScale(undefined)).toBe(50);
    expect(parseAppTextScale('')).toBe(50);
    expect(parseAppTextScale('abc')).toBe(50);
    expect(parseAppTextScale(10)).toBe(25);
    expect(parseAppTextScale(999)).toBe(300);
    expect(parseAppTextScale(109.6)).toBe(110);
  });

  it('50% 等于现有视觉字号（倍率 1），其余按比例换算', () => {
    expect(appTextScaleFactor(50)).toBe(1);
    expect(appTextScaleFactor(25)).toBeCloseTo(0.5, 5);
    expect(appTextScaleFactor(100)).toBeCloseTo(2, 5);
    expect(appTextScaleFactor(300)).toBe(6);
  });
});
