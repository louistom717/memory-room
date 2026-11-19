import { describe, expect, it } from 'vitest';
import { resizePhotoBoxAnchored, resizeTextBox } from '../../src/shared/albumLayout.ts';

const base = { x: 0.2, y: 0.2, w: 0.4, h: 0.2 };

describe('排版框缩放：四角拖拽的几何计算', () => {
  it('照片拖任意角都保持原比例，并锚定对角', () => {
    const aspect = 2;
    const se = resizePhotoBoxAnchored(base, aspect, 'se', 0.1, 0.05);
    expect(se.x).toBeCloseTo(base.x);
    expect(se.y).toBeCloseTo(base.y);
    expect(se.w / se.h).toBeCloseTo(aspect);

    const nw = resizePhotoBoxAnchored(base, aspect, 'nw', -0.1, -0.05);
    expect(nw.x + nw.w).toBeCloseTo(base.x + base.w);
    expect(nw.y + nw.h).toBeCloseTo(base.y + base.h);
    expect(nw.w / nw.h).toBeCloseTo(aspect);

    const ne = resizePhotoBoxAnchored(base, aspect, 'ne', 0.1, -0.05);
    expect(ne.x).toBeCloseTo(base.x);
    expect(ne.y + ne.h).toBeCloseTo(base.y + base.h);
    expect(ne.w / ne.h).toBeCloseTo(aspect);

    const sw = resizePhotoBoxAnchored(base, aspect, 'sw', -0.1, 0.05);
    expect(sw.x + sw.w).toBeCloseTo(base.x + base.w);
    expect(sw.y).toBeCloseTo(base.y);
    expect(sw.w / sw.h).toBeCloseTo(aspect);
  });

  it('照片缩放不会越出页面，也不会缩到不可见', () => {
    const aspect = 1.5;
    const huge = resizePhotoBoxAnchored({ x: 0.1, y: 0.1, w: 0.3, h: 0.2 }, aspect, 'nw', -2, -2);
    expect(huge.x).toBeGreaterThanOrEqual(0);
    expect(huge.y).toBeGreaterThanOrEqual(0);
    expect(huge.x + huge.w).toBeLessThanOrEqual(1 + 1e-9);
    expect(huge.y + huge.h).toBeLessThanOrEqual(1 + 1e-9);

    const tiny = resizePhotoBoxAnchored({ ...base }, aspect, 'nw', 2, 2);
    expect(tiny.w).toBeGreaterThanOrEqual(0.05);
    expect(tiny.w / tiny.h).toBeCloseTo(aspect);
  });

  it('文字框自由改宽高，锚定对角且保留最小尺寸', () => {
    const bigger = resizeTextBox(base, 'se', 0.1, 0.1);
    expect(bigger.x).toBeCloseTo(0.2);
    expect(bigger.y).toBeCloseTo(0.2);
    expect(bigger.w).toBeCloseTo(0.5);
    expect(bigger.h).toBeCloseTo(0.3);

    const nw = resizeTextBox(base, 'nw', -0.1, -0.1);
    expect(nw.x + nw.w).toBeCloseTo(base.x + base.w);
    expect(nw.y + nw.h).toBeCloseTo(base.y + base.h);

    const tiny = resizeTextBox(base, 'se', -10, -10);
    expect(tiny.w).toBeGreaterThanOrEqual(0.04);
    expect(tiny.h).toBeGreaterThanOrEqual(0.03);
  });
});
