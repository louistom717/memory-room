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

describe('背景墙随缩放与拖拽同步变化', () => {
  it('画布把视图的缩放与平移写成 CSS 变量，纹理层跟着一起动', () => {
    expect(wallPage).toMatch(/style=\{wallBackdropVars\(view\) as CSSProperties\}/);
    const canvas = rule('.wall-canvas');
    expect(canvas).toMatch(/--wall-zoom:\s*1/);
    expect(canvas).toMatch(/--wall-pan-x:\s*0px/);
    expect(canvas).toMatch(/--wall-pan-y:\s*0px/);
  });

  it('纹理放在独立的 ::before 层：瓦片大小乘缩放、原点跟平移，并且是重复图案', () => {
    const layer = rule('.wall-canvas::before');
    expect(layer).toMatch(/background-repeat:\s*repeat/);
    expect(layer).toMatch(/inset:\s*0/);

    for (const key of ['cork', 'linen', 'dusk']) {
      const texture = rule(`.wallpaper-${key}::before`);
      expect(texture).toMatch(/background-image:/);
      expect(texture).toMatch(/background-size:[^;]*var\(--wall-zoom\)/);
      expect(texture).toMatch(/background-position:[^;]*var\(--wall-pan-x\)[^;]*var\(--wall-pan-y\)/);
    }
  });

  it('墙纸选择器只负责底色与侧光，色块预览不再复用画布纹理类', () => {
    expect(wallPage).toMatch(/wall-paper-dot swatch-\$\{key\}/);
    expect(wallPage).not.toMatch(/wall-paper-dot wallpaper-\$\{key\}/);
    for (const key of ['cork', 'linen', 'dusk']) {
      expect(rule(`.swatch-${key}`)).toMatch(/background/);
    }
    expect(rule('.wallpaper-cork')).not.toMatch(/radial-gradient/);
  });
});
