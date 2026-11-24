import { describe, expect, it } from 'vitest';
import {
  resizeWallByHandle,
  WALL_RESIZE_HANDLES,
  wallResizeCursor,
} from '../../src/shared/wall.ts';

describe('拍立得八向缩放', () => {
  it('拖右边只改宽度，宽度增加、中心右移一半', () => {
    const next = resizeWallByHandle(1, 1, 0.4, 0.3, 'e');
    expect(next.width).toBeCloseTo(1.4, 6);
    expect(next.height).toBe(1);
    expect(next.shiftX).toBeCloseTo(0.2, 6);
    expect(next.shiftY).toBe(0);
  });

  it('拖左边同样只改宽度，宽度减少、中心仍右移一半以锁住右边', () => {
    const next = resizeWallByHandle(1, 1, 0.4, 0, 'w');
    expect(next.width).toBeCloseTo(0.6, 6);
    expect(next.height).toBe(1);
    expect(next.shiftX).toBeCloseTo(0.2, 6);
    expect(next.shiftY).toBe(0);
  });

  it('拖上边只改高度，拖下边同样只改高度', () => {
    const top = resizeWallByHandle(1, 1, 0, 0.5, 'n');
    expect(top.height).toBeCloseTo(0.5, 6);
    expect(top.width).toBe(1);
    expect(top.shiftX).toBe(0);
    expect(top.shiftY).toBeCloseTo(0.25, 6);

    const bottom = resizeWallByHandle(1, 1, 0, 0.5, 's');
    expect(bottom.height).toBeCloseTo(1.5, 6);
    expect(bottom.width).toBe(1);
    expect(bottom.shiftY).toBeCloseTo(0.25, 6);
  });

  it('四个角同时改宽高，并按拖动方向移动中心', () => {
    const se = resizeWallByHandle(1, 1, 0.2, 0.4, 'se');
    expect(se.width).toBeCloseTo(1.2, 6);
    expect(se.height).toBeCloseTo(1.4, 6);
    expect(se.shiftX).toBeCloseTo(0.1, 6);
    expect(se.shiftY).toBeCloseTo(0.2, 6);

    const nw = resizeWallByHandle(1, 1, 0.2, 0.4, 'nw');
    expect(nw.width).toBeCloseTo(0.8, 6);
    expect(nw.height).toBeCloseTo(0.6, 6);
    expect(nw.shiftX).toBeCloseTo(0.1, 6);
    expect(nw.shiftY).toBeCloseTo(0.2, 6);

    const ne = resizeWallByHandle(1, 1, 0.2, 0.4, 'ne');
    expect(ne.width).toBeCloseTo(1.2, 6);
    expect(ne.height).toBeCloseTo(0.6, 6);

    const sw = resizeWallByHandle(1, 1, 0.2, 0.4, 'sw');
    expect(sw.width).toBeCloseTo(0.8, 6);
    expect(sw.height).toBeCloseTo(1.4, 6);
  });

  it('八个把手齐全，任意缩到负值也只兜底成极小正数', () => {
    expect(WALL_RESIZE_HANDLES).toEqual(['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']);
    const tiny = resizeWallByHandle(1, 1, 9, 9, 'nw');
    expect(tiny.width).toBeGreaterThan(0);
    expect(tiny.height).toBeGreaterThan(0);
  });

  it('光标跟随旋转：90° 后横竖与对角线互换', () => {
    expect(wallResizeCursor('se', 0)).toBe('nwse-resize');
    expect(wallResizeCursor('se', 90)).toBe('nesw-resize');
    expect(wallResizeCursor('e', 0)).toBe('ew-resize');
    expect(wallResizeCursor('e', 90)).toBe('ns-resize');
    expect(wallResizeCursor('n', 0)).toBe('ns-resize');
    expect(wallResizeCursor('n', 90)).toBe('ew-resize');
  });
});
