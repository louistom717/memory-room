import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mirrorTilePlan } from '../../src/client/lib/wallTexture.ts';

const source = readFileSync(new URL('../../src/client/lib/wallTexture.ts', import.meta.url), 'utf8');

describe('自定义墙纸镜像拼接', () => {
  it('镜像瓦片是原图的两倍宽高，每格仍是原图比例', () => {
    expect(mirrorTilePlan(800, 600)).toEqual({
      width: 800,
      height: 600,
      tileWidth: 1600,
      tileHeight: 1200,
    });
    expect(mirrorTilePlan(100, 50)).toEqual({
      width: 100,
      height: 50,
      tileWidth: 200,
      tileHeight: 100,
    });
  });

  it('大图先收敛到上限再翻倍，避免合成瓦片过大', () => {
    expect(mirrorTilePlan(3200, 1600, 1600)).toEqual({
      width: 1600,
      height: 800,
      tileWidth: 3200,
      tileHeight: 1600,
    });
    expect(mirrorTilePlan(400, 800, 1600)).toEqual({
      width: 400,
      height: 800,
      tileWidth: 800,
      tileHeight: 1600,
    });
  });

  it('尺寸非法时返回 null，调用方回退原图平铺', () => {
    expect(mirrorTilePlan(0, 600)).toBeNull();
    expect(mirrorTilePlan(800, 0)).toBeNull();
    expect(mirrorTilePlan(-10, 10)).toBeNull();
    expect(mirrorTilePlan(Number.NaN, 10)).toBeNull();
  });

  it('合成时原图 + 水平翻转 + 垂直翻转，边界天然同色', () => {
    // 2×2 画布：左上原图、右上水平镜像、下半部分整体垂直镜像
    expect(source).toMatch(/tile\.width = tileWidth/);
    expect(source).toMatch(/tile\.height = tileHeight/);
    expect(source).toMatch(/ctx\.translate\(tileWidth, 0\);\s*ctx\.scale\(-1, 1\)/);
    expect(source).toMatch(/ctx\.translate\(0, tileHeight\);\s*ctx\.scale\(1, -1\)/);
    expect(source).toMatch(/toDataURL\('image\/jpeg', 0\.92\)/);
  });
});
