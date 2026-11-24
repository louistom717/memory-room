import { describe, expect, it } from 'vitest';
import {
  normalizePolaroidCaptionSize,
  polaroidCaptionFontSize,
  WALL_POLAROID_CAPTION_SIZE_DEFAULT,
} from '../../src/shared/wall.ts';

describe('拍立得底部文字字号', () => {
  it('倍率默认 1，非法值与 0 都回退 1', () => {
    expect(WALL_POLAROID_CAPTION_SIZE_DEFAULT).toBe(1);
    expect(normalizePolaroidCaptionSize(undefined)).toBe(1);
    expect(normalizePolaroidCaptionSize(null)).toBe(1);
    expect(normalizePolaroidCaptionSize('')).toBe(1);
    expect(normalizePolaroidCaptionSize('  ')).toBe(1);
    expect(normalizePolaroidCaptionSize(0)).toBe(1);
    expect(normalizePolaroidCaptionSize(-3)).toBe(1);
    expect(normalizePolaroidCaptionSize('abc')).toBe(1);
    expect(normalizePolaroidCaptionSize(Number.NaN)).toBe(1);
  });

  it('合法倍率原样保留，放大不设上限，只做 3 位小数收敛', () => {
    expect(normalizePolaroidCaptionSize('2.5')).toBe(2.5);
    expect(normalizePolaroidCaptionSize(0.4)).toBe(0.4);
    expect(normalizePolaroidCaptionSize(120)).toBe(120);
    expect(normalizePolaroidCaptionSize(1.23456)).toBe(1.235);
  });

  it('字号随相纸缩放并乘倍率，默认倍率保持旧版 12px', () => {
    expect(polaroidCaptionFontSize(1)).toBe(12);
    expect(polaroidCaptionFontSize(1, 1)).toBe(12);
    expect(polaroidCaptionFontSize(1, 2)).toBe(24);
    expect(polaroidCaptionFontSize(2)).toBe(24);
    expect(polaroidCaptionFontSize(1, 0)).toBe(12);
    expect(polaroidCaptionFontSize(1, 120)).toBe(1440);
    // 相纸缩得很小时仍保留 9px 下限
    expect(polaroidCaptionFontSize(0.5)).toBe(9);
  });
});
