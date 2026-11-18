import { describe, expect, it } from 'vitest';
import { containRect } from '../../src/shared/fit.ts';

describe('影集照片不裁切', () => {
  it('横图放进竖版心：宽度占满，高度等比缩小，比例不变', () => {
    const placed = containRect({ width: 800, height: 600 }, { width: 400, height: 400 });
    expect(placed.width).toBeCloseTo(400, 6);
    expect(placed.height).toBeCloseTo(300, 6);
    expect(placed.x).toBeCloseTo(0, 6);
    expect(placed.y).toBeCloseTo(50, 6);
    expect(placed.width / placed.height).toBeCloseTo(800 / 600, 6);
  });

  it('竖图放进横向版心：高度占满，宽度等比缩小', () => {
    const placed = containRect({ width: 600, height: 900 }, { width: 500, height: 300 });
    expect(placed.height).toBeCloseTo(300, 6);
    expect(placed.width).toBeCloseTo(200, 6);
    expect(placed.y).toBeCloseTo(0, 6);
    expect(placed.x).toBeCloseTo(150, 6);
  });

  it('照片与版心比例一致时正好铺满，不产生额外留白', () => {
    const placed = containRect({ width: 1000, height: 500 }, { width: 200, height: 100 });
    expect(placed).toEqual({ x: 0, y: 0, width: 200, height: 100 });
  });

  it('任何比例都不会超出目标框，也不会放大到变形', () => {
    const box = { width: 320, height: 180 };
    for (const image of [
      { width: 4000, height: 3000 },
      { width: 3000, height: 4000 },
      { width: 1, height: 1 },
      { width: 1800, height: 1200 },
    ]) {
      const placed = containRect(image, box);
      expect(placed.width).toBeLessThanOrEqual(box.width + 1e-9);
      expect(placed.height).toBeLessThanOrEqual(box.height + 1e-9);
      expect(placed.x).toBeGreaterThanOrEqual(0);
      expect(placed.y).toBeGreaterThanOrEqual(0);
      expect(placed.width / placed.height).toBeCloseTo(image.width / image.height, 6);
    }
  });
});
