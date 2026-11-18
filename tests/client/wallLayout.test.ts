import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../../src/client/styles/wall.css', import.meta.url), 'utf8');
const wallPage = readFileSync(new URL('../../src/client/pages/WallPage.tsx', import.meta.url), 'utf8');

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  return match?.[1] ?? '';
}

describe('随心贴顶栏不遮挡右上角按钮', () => {
  it('页面整体下移一个顶栏高度，固定顶栏不会盖住「＋ 贴一张」', () => {
    const page = rule('.wall-page');
    expect(page).toMatch(/margin-top:\s*var\(--topbar-h\)/);
    expect(page).toMatch(/min-height:\s*calc\(100vh\s*-\s*var\(--topbar-h\)\)/);
  });

  it('顶栏高度变量仍然存在，偏移量有明确来源', () => {
    const base = readFileSync(new URL('../../src/client/styles/base.css', import.meta.url), 'utf8');
    expect(base).toMatch(/--topbar-h:\s*\d+px/);
  });
});

describe('随心贴背景板没有隐形边界', () => {
  it('拖动便签时坐标不夹取，拖多远都按位移原样更新', () => {
    expect(wallPage).toMatch(/x:\s*normalizeWallPoint\(originX \+ dx\)/);
    expect(wallPage).toMatch(/y:\s*normalizeWallPoint\(originY \+ dy\)/);
    expect(wallPage).not.toMatch(/clampWallPoint/);
    expect(wallPage).not.toMatch(/Math\.min\(1, Math\.max\(0, Math\.round\(\(origin[XY] \+ d[xy]\)/);
  });
});

describe('随心贴拖拽背景板更灵敏', () => {
  it('不再等待长按计时器，移动超过阈值立即平移并合并到动画帧', () => {
    expect(wallPage).not.toMatch(/WALL_PAN_HOLD_MS/);
    expect(wallPage).toMatch(/WALL_PAN_START_PX/);
    expect(wallPage).toMatch(/requestAnimationFrame/);
    expect(wallPage).toMatch(/setView\(panWallView\(origin, latest\.dx, latest\.dy\)\)/);
  });
});
