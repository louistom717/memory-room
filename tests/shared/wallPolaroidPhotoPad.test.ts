import { describe, expect, it } from 'vitest';
import {
  WALL_POLAROID_PAD_DEFAULT,
  WALL_POLAROID_PAD_MAX,
  normalizePolaroidPhotoPad,
  polaroidPhotoInsets,
} from '../../src/shared/wall.ts';

describe('拍立得照片四边留白', () => {
  it('默认留白保持原相纸比例：上 9、右 9、下 32、左 9', () => {
    expect(WALL_POLAROID_PAD_DEFAULT).toEqual({ top: 9, right: 9, bottom: 32, left: 9 });
    expect(polaroidPhotoInsets({ scale: 1 })).toEqual({ top: 9, right: 9, bottom: 32, left: 9 });
  });

  it('四边各自独立：横向只跟宽度倍数，纵向只跟高度倍数', () => {
    expect(
      polaroidPhotoInsets({
        scale: 1,
        width: 2,
        height: 3,
        photoPadTop: 4,
        photoPadRight: 5,
        photoPadBottom: 6,
        photoPadLeft: 7,
      }),
    ).toEqual({ top: 12, right: 10, bottom: 18, left: 14 });
  });

  it('只有一侧改动时，另外三边保持原值', () => {
    expect(polaroidPhotoInsets({ photoPadTop: 0 })).toEqual({
      top: 0,
      right: 9,
      bottom: 32,
      left: 9,
    });
    expect(polaroidPhotoInsets({ photoPadLeft: 40 })).toEqual({
      top: 9,
      right: 9,
      bottom: 32,
      left: 40,
    });
  });

  it('留白随相纸缩放一起变化，非法缩放回退 1 倍', () => {
    expect(polaroidPhotoInsets({ scale: 2 })).toEqual({
      top: 18,
      right: 18,
      bottom: 64,
      left: 18,
    });
    expect(polaroidPhotoInsets({ scale: 0 })).toEqual({ top: 9, right: 9, bottom: 32, left: 9 });
  });

  it('非法值回退默认，负数归零，超过上限夹住，保留一位小数', () => {
    expect(normalizePolaroidPhotoPad(undefined, 9)).toBe(9);
    expect(normalizePolaroidPhotoPad('abc', 9)).toBe(9);
    expect(normalizePolaroidPhotoPad(-4, 9)).toBe(0);
    expect(normalizePolaroidPhotoPad(WALL_POLAROID_PAD_MAX + 50, 9)).toBe(WALL_POLAROID_PAD_MAX);
    expect(normalizePolaroidPhotoPad(12.34, 9)).toBe(12.3);
  });
});
