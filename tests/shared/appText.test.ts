import { describe, expect, it } from 'vitest';
import {
  DEFAULT_APP_TEXT_SCALE,
  MAX_APP_TEXT_SCALE,
  MIN_APP_TEXT_SCALE,
  appTextScaleFactor,
  migrateAppTextScale,
  parseAppTextScale,
} from '../../src/shared/appText.ts';

describe('界面文字大小：默认、区间与倍率', () => {
  it('默认 1.0 倍，可调区间为 1.0–2.5', () => {
    expect(DEFAULT_APP_TEXT_SCALE).toBe(1);
    expect(MIN_APP_TEXT_SCALE).toBe(1);
    expect(MAX_APP_TEXT_SCALE).toBe(2.5);
  });

  it('缺失或损坏时回到 1.0，越界值被夹紧并保留一位小数', () => {
    expect(parseAppTextScale(null)).toBe(1);
    expect(parseAppTextScale(undefined)).toBe(1);
    expect(parseAppTextScale('')).toBe(1);
    expect(parseAppTextScale('abc')).toBe(1);
    expect(parseAppTextScale(0.2)).toBe(1);
    expect(parseAppTextScale(9)).toBe(2.5);
    expect(parseAppTextScale(1.03)).toBe(1);
    expect(parseAppTextScale(1.46)).toBe(1.5);
    expect(parseAppTextScale('1.8')).toBe(1.8);
  });

  it('1.0 等于现有视觉字号，2.5 即 2.5 倍', () => {
    expect(appTextScaleFactor(1)).toBe(1);
    expect(appTextScaleFactor(1.5)).toBeCloseTo(1.5, 5);
    expect(appTextScaleFactor(2.5)).toBe(2.5);
  });

  it('旧版百分比平滑换算到倍率：50→1.0、115→2.3，超出新区间后夹紧', () => {
    expect(migrateAppTextScale(50)).toBe(1);
    expect(migrateAppTextScale(100)).toBe(2);
    expect(migrateAppTextScale(115)).toBe(2.3);
    expect(migrateAppTextScale(25)).toBe(1);
    expect(migrateAppTextScale(300)).toBe(2.5);
    expect(migrateAppTextScale(1.7)).toBe(1.7);
    expect(migrateAppTextScale(undefined)).toBe(1);
  });
});
