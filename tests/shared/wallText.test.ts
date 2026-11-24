import { describe, expect, it } from 'vitest';
import {
  WALL_TEXT_DEFAULT_FONT_SIZE,
  WALL_TEXT_FONT_SIZE_SLIDER_MAX,
  WALL_TEXT_MIN_FONT_SIZE,
  normalizeWallTextFontSize,
} from '../../src/shared/wall.ts';

describe('随心贴：独立文本框', () => {
  it('字号缺省、0、负数与非数字回退 18，正数不设上限', () => {
    expect(WALL_TEXT_DEFAULT_FONT_SIZE).toBe(18);
    // 滑块范围放宽，超过旧上限的正数字号仍然原样保留
    expect(WALL_TEXT_FONT_SIZE_SLIDER_MAX).toBeGreaterThan(72);
    expect(WALL_TEXT_MIN_FONT_SIZE).toBeGreaterThan(0);

    expect(normalizeWallTextFontSize(undefined)).toBe(18);
    expect(normalizeWallTextFontSize('bad')).toBe(18);
    expect(normalizeWallTextFontSize(0)).toBe(18);
    expect(normalizeWallTextFontSize(-12)).toBe(18);
    expect(normalizeWallTextFontSize(4)).toBe(4);
    expect(normalizeWallTextFontSize(300)).toBe(300);
    expect(normalizeWallTextFontSize('24.6')).toBe(25);
  });
});
