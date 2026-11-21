import { describe, expect, it } from 'vitest';
import {
  WALL_TEXT_DEFAULT_FONT_SIZE,
  WALL_TEXT_MAX_FONT_SIZE,
  WALL_TEXT_MIN_FONT_SIZE,
  clampWallTextFontSize,
} from '../../src/shared/wall.ts';

describe('随心贴：独立文本框', () => {
  it('字号缺省回退 18，越界夹到 10～72', () => {
    expect(WALL_TEXT_DEFAULT_FONT_SIZE).toBe(18);
    expect(clampWallTextFontSize(undefined)).toBe(18);
    expect(clampWallTextFontSize('bad')).toBe(18);
    expect(clampWallTextFontSize(4)).toBe(WALL_TEXT_MIN_FONT_SIZE);
    expect(clampWallTextFontSize(300)).toBe(WALL_TEXT_MAX_FONT_SIZE);
    expect(clampWallTextFontSize('24.6')).toBe(25);
  });
});
