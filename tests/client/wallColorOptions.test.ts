import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const page = readFileSync(
  new URL('../../src/client/pages/WallPage.tsx', import.meta.url),
  'utf8',
);
const css = readFileSync(new URL('../../src/client/styles/wall.css', import.meta.url), 'utf8');

describe('随心贴拍立得日期颜色', () => {
  it('检查栏复用选色盘，选中的颜色写回 dateColor', () => {
    expect(page).toContain('label="日期颜色"');
    expect(page).toContain('color={selected.dateColor ?? WALL_POLAROID_DATE_COLOR_DEFAULT}');
    expect(page).toMatch(/dateColor: patch\.color/);
  });

  it('日期纯色按保存的颜色渲染，没选色时沿用相纸默认墨色', () => {
    expect(page).toContain('normalizeWallColor(item.dateColor) ?? undefined');
    expect(page).toContain("color: dateGradient");
  });

  it('日期渐变与文字同规格：共用控件、同字段持久化、背景裁切到文字', () => {
    expect(page).toContain('gradient={selected.dateColorGradient}');
    expect(page).toContain('dateColorGradient: patch.colorGradient');
    expect(page).toContain('const dateGradient = wallGradientCss(item.dateColorGradient);');
    expect(page).toContain("WebkitBackgroundClip: dateGradient ? 'text' : undefined");
    expect(page).toContain("backgroundClip: dateGradient ? 'text' : undefined");
  });
});

describe('随心贴文本框文字渐变', () => {
  it('方向和两个色块收在同一个控件里，纯色仍是原来的选色盘', () => {
    expect(page).toContain('function WallGradientColorField');
    expect(page).toContain('aria-label={`${label}方向`}');
    expect(page).toContain('WALL_GRADIENT_DIRECTIONS.map');
    expect(page).toContain('aria-label="渐变起点色"');
    expect(page).toContain('aria-label="渐变终点色"');
    expect(page).toContain('<option value="solid">纯色</option>');
    // 切回纯色时清掉渐变，行为和以前一致
    expect(page).toContain('onChange({ colorGradient: undefined })');
  });

  it('渐变把背景裁切到文字，纯色仍然直接用 color', () => {
    expect(page).toContain('const gradient = wallGradientCss(item.colorGradient);');
    expect(page).toContain("color: gradient ? 'transparent' : item.color");
    expect(page).toContain('backgroundImage: gradient');
    expect(page).toContain("WebkitBackgroundClip: gradient ? 'text' : undefined");
    expect(page).toContain("backgroundClip: gradient ? 'text' : undefined");
  });

  it('控件在检查栏内收缩，不会横向溢出', () => {
    expect(css).toMatch(/\.wall-gradient-direction \{[^}]*width: 100%/s);
    expect(css).toMatch(
      /\.wall-gradient-colors \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/s,
    );
    expect(css).toMatch(/\.wall-gradient-swatch \{[^}]*min-width: 0/s);
  });
});
