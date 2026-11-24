import { describe, expect, it } from 'vitest';
import {
  resizeWallByHandle,
  resizeWallPolaroidFromDrag,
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

describe('拍立得拖动缩放：拖边只动一边', () => {
  const wall = { unit: 150, wallWidth: 600, wallHeight: 700 };
  const item = { x: 0.5, y: 0.5, width: 1, height: 1, rotation: 0 };

  it('拖上边：上边跟着走，下边完全不动', () => {
    const next = resizeWallPolaroidFromDrag(item, 0, 30, { ...wall, handle: 'n' });
    expect(next).not.toBeNull();
    expect(next!.height).toBeCloseTo(0.8, 6);
    expect(next!.width).toBe(1);
    const top = next!.y * wall.wallHeight - (next!.height * wall.unit) / 2;
    const bottom = next!.y * wall.wallHeight + (next!.height * wall.unit) / 2;
    // 原上边 275、下边 425；拖 30px 后上边 305，下边仍是 425
    expect(top).toBeCloseTo(305, 1);
    expect(bottom).toBeCloseTo(425, 1);
  });

  it('拖下边：下边跟着走，上边完全不动', () => {
    const next = resizeWallPolaroidFromDrag(item, 0, 30, { ...wall, handle: 's' });
    expect(next!.height).toBeCloseTo(1.2, 6);
    const top = next!.y * wall.wallHeight - (next!.height * wall.unit) / 2;
    expect(top).toBeCloseTo(275, 1);
  });

  it('拖左右边同样只改一条边，宽度变化不被均分', () => {
    const right = resizeWallPolaroidFromDrag(item, 30, 0, { ...wall, handle: 'e' });
    expect(right!.width).toBeCloseTo(1.2, 6);
    expect(right!.x).toBeCloseTo(0.5 + 15 / 600, 6);
    const leftEdge = right!.x * wall.wallWidth - (right!.width * wall.unit) / 2;
    expect(leftEdge).toBeCloseTo(225, 5);

    const left = resizeWallPolaroidFromDrag(item, 30, 0, { ...wall, handle: 'w' });
    expect(left!.width).toBeCloseTo(0.8, 6);
    const rightEdge = left!.x * wall.wallWidth + (left!.width * wall.unit) / 2;
    expect(rightEdge).toBeCloseTo(375, 5);
  });

  it('拖角同时改宽高，对角保持不动', () => {
    const next = resizeWallPolaroidFromDrag(item, 15, 15, { ...wall, handle: 'se' });
    expect(next!.width).toBeCloseTo(1.1, 6);
    expect(next!.height).toBeCloseTo(1.1, 6);
    const leftEdge = next!.x * wall.wallWidth - (next!.width * wall.unit) / 2;
    const topEdge = next!.y * wall.wallHeight - (next!.height * wall.unit) / 2;
    expect(leftEdge).toBeCloseTo(225, 1);
    expect(topEdge).toBeCloseTo(275, 1);
  });

  it('旋转 90° 后，屏幕竖向拖动对应相纸的横向边', () => {
    const next = resizeWallPolaroidFromDrag(
      { ...item, rotation: 90 },
      0,
      30,
      { ...wall, handle: 'e' },
    );
    expect(next!.width).toBeCloseTo(1.2, 6);
    expect(next!.height).toBe(1);
    // 本地中心向 +x 移，旋转 90° 后变成屏幕向下
    expect(next!.x).toBeCloseTo(0.5, 6);
    expect(next!.y).toBeCloseTo(0.5 + 15 / 700, 3);
  });

  it('尺寸非法时返回 null，调用方可以安全跳过', () => {
    expect(resizeWallPolaroidFromDrag(item, 10, 10, { unit: 0, wallWidth: 600, wallHeight: 700, handle: 'se' })).toBeNull();
    expect(resizeWallPolaroidFromDrag(item, 10, 10, { unit: 150, wallWidth: 0, wallHeight: 700, handle: 'se' })).toBeNull();
  });
});
