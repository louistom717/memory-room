import { describe, expect, it } from 'vitest';
import {
  APP_TEXT_COLOR_FALLBACK,
  APP_TEXT_COLOR_PRESETS,
  DEFAULT_APP_TEXT_COLOR,
  contrastRatio,
  parseAppTextColor,
} from '../../src/shared/appTextColor.ts';

describe('界面文字颜色', () => {
  it('默认不覆盖，保持现有墨色', () => {
    expect(DEFAULT_APP_TEXT_COLOR).toBeNull();
    expect(APP_TEXT_COLOR_FALLBACK).toBe('#24211d');
    expect(parseAppTextColor(null)).toBeNull();
    expect(parseAppTextColor(undefined)).toBeNull();
    expect(parseAppTextColor('')).toBeNull();
  });

  it('统一保存为 #rrggbb，兼容短写与大小写', () => {
    expect(parseAppTextColor('#3B6EA5')).toBe('#3b6ea5');
    expect(parseAppTextColor('#abc')).toBe('#aabbcc');
    expect(parseAppTextColor('b45309')).toBe('#b45309');
  });

  it('损坏的值回到默认，不写入奇怪的颜色', () => {
    expect(parseAppTextColor('not-a-color')).toBeNull();
    expect(parseAppTextColor('#12345')).toBeNull();
    expect(parseAppTextColor(42)).toBeNull();
  });
});

describe('深色文字预设', () => {
  it('新增两套深色预设，默认仍不覆盖', () => {
    expect(APP_TEXT_COLOR_PRESETS).toHaveLength(2);
    expect(DEFAULT_APP_TEXT_COLOR).toBeNull();
    for (const preset of APP_TEXT_COLOR_PRESETS) {
      expect(parseAppTextColor(preset.color)).toBe(preset.color);
    }
  });

  it('深色字落在默认浅色纸上，正文对比不低于 7:1', () => {
    for (const preset of APP_TEXT_COLOR_PRESETS) {
      expect(contrastRatio(preset.color, '#f7f4ee')).toBeGreaterThanOrEqual(7);
    }
  });
});
