import { describe, expect, it } from 'vitest';
import {
  WALL_POLAROID_TEXTURES,
  WALL_POLAROID_TEXTURE_DEFAULT,
  WALL_POLAROID_TEXTURE_LABELS,
  normalizePolaroidTexture,
} from '../../src/shared/wall.ts';

describe('拍立得相纸质感', () => {
  it('提供哑光、绒面、微光泽、艺术纸四种质感，默认哑光', () => {
    expect([...WALL_POLAROID_TEXTURES]).toEqual(['matte', 'velvet', 'satin', 'art']);
    expect(WALL_POLAROID_TEXTURE_DEFAULT).toBe('matte');
    expect(WALL_POLAROID_TEXTURE_LABELS).toEqual({
      matte: '哑光',
      velvet: '绒面',
      satin: '微光泽',
      art: '艺术纸',
    });
  });

  it('合法值原样返回，旧数据与非法值回退哑光', () => {
    for (const texture of WALL_POLAROID_TEXTURES) {
      expect(normalizePolaroidTexture(texture)).toBe(texture);
    }
    expect(normalizePolaroidTexture(undefined)).toBe('matte');
    expect(normalizePolaroidTexture(null)).toBe('matte');
    expect(normalizePolaroidTexture('glossy')).toBe('matte');
    expect(normalizePolaroidTexture(42)).toBe('matte');
  });
});
