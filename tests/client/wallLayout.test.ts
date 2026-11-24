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

describe('随心贴改版：选择栏移到左栏，墙面放大', () => {
  it('墙面与墙纸选择栏放进左侧 wall-side，顺序仍在画布之前', () => {
    const sideAt = wallPage.indexOf('<aside className="wall-side">');
    const tabsAt = wallPage.indexOf('className="wall-tabs"');
    const papersAt = wallPage.indexOf('className="wall-wallpapers"');
    const canvasAt = wallPage.indexOf('wall-canvas wallpaper-');
    expect(sideAt).toBeGreaterThan(-1);
    expect(tabsAt).toBeGreaterThan(sideAt);
    expect(papersAt).toBeGreaterThan(tabsAt);
    expect(canvasAt).toBeGreaterThan(papersAt);
    expect(wallPage).toMatch(/<\/aside>\s*<\/div>|<\/aside>\s*\n\s*<div/);
  });

  it('三栏布局：左栏固定，墙面弹性放大，右侧说明面板跟在最后', () => {
    const stage = rule('.wall-stage');
    expect(stage).toMatch(/grid-template-columns:\s*148px\s+minmax\(0,\s*1fr\)\s+256px/);
    // 中间是唯一弹性列，左右两栏固定；右栏加宽后画布让出对应宽度
    expect(stage.match(/1fr/g)).toHaveLength(1);
    expect(stage).toMatch(/148px/);
    expect(stage).toMatch(/256px/);
    expect(wallPage.indexOf('className="wall-inspector"')).toBeGreaterThan(
      wallPage.indexOf('wall-canvas wallpaper-'),
    );
    expect(rule('.wall-inner')).toMatch(/max-width:\s*1760px/);
  });

  it('左栏竖排，墙面高度接近整屏但底部留白', () => {
    expect(rule('.wall-side')).toMatch(/flex-direction:\s*column/);
    expect(rule('.wall-side .wall-tabs')).toMatch(/flex-direction:\s*column/);
    expect(rule('.wall-side .wall-wallpapers')).toMatch(/flex-direction:\s*column/);
    expect(rule('.wall-side .wall-tab')).toMatch(/width:\s*100%/);
    expect(rule('.wall-canvas')).toMatch(/min-height:\s*75vh/);
    expect(rule('.wall-inner')).toMatch(/padding:\s*26px 24px 72px/);
  });

  it('窄屏回到单列，选择栏横向排列在画布上方', () => {
    const narrow = css.slice(css.indexOf('@media (max-width: 900px)'));
    expect(narrow).toMatch(/\.wall-stage\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
    expect(narrow).toMatch(/\.wall-side\s*\{[^}]*flex-direction:\s*row/);
  });
});

describe('右侧检查栏不向下延伸整条', () => {
  it('高度限制在墙面画布范围内，超长内容内部竖向滚动', () => {
    const inspector = rule('.wall-inspector');
    expect(inspector).toMatch(/max-height:\s*75vh/);
    expect(inspector).toMatch(/overflow-y:\s*auto/);
  });

  it('只保留竖向滚动，横向不出现滚动条且控件可收缩、不被裁切', () => {
    const inspector = rule('.wall-inspector');
    expect(inspector).toMatch(/overflow-x:\s*hidden/);
    // 竖向滚动条始终预留位置，内容宽度不会因滚动条出现而变化
    expect(inspector).toMatch(/scrollbar-gutter:\s*stable/);
    // 网格子项与输入控件都允许收缩，长字体名不会把面板撑宽
    expect(css).toMatch(
      /\.wall-inspector > \*,\s*\.wall-field,\s*\.wall-field > \*\s*\{[^}]*min-width:\s*0/,
    );
    expect(css).toMatch(/\.wall-field textarea,\s*\.wall-field input\s*\{[^}]*min-width:\s*0/);
    expect(css).toMatch(/\.wall-field textarea,\s*\.wall-field input\s*\{[^}]*max-width:\s*100%/);
  });

  it('窄屏检查栏在画布下方，取消高度限制与内部滚动', () => {
    const narrow = css.slice(css.indexOf('@media (max-width: 900px)'));
    expect(narrow).toMatch(/\.wall-inspector\s*\{[^}]*max-height:\s*none/);
    expect(narrow).toMatch(/\.wall-inspector\s*\{[^}]*overflow:\s*visible/);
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
    expect(wallPage).toMatch(/\.\.\.wallBackdropVars\(view\),/);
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
