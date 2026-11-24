import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const editor = readFileSync(new URL('../../src/client/pages/AlbumEditor.tsx', import.meta.url), 'utf8');
const cover = readFileSync(new URL('../../src/client/components/AlbumCover.tsx', import.meta.url), 'utf8');
const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');
const pdf = readFileSync(new URL('../../src/server/media/pdf.ts', import.meta.url), 'utf8');

describe('影集文字渐变：编辑器控件', () => {
  it('文字颜色可切纯色与 10 个渐变方向', () => {
    expect(editor).toContain('aria-label="文字颜色方向"');
    expect(editor).toContain('<option value="solid">纯色</option>');
    expect(editor).toContain('WALL_GRADIENT_DIRECTIONS.map');
    expect(editor).toContain('WALL_GRADIENT_DIRECTION_LABELS');
  });

  it('渐变模式给出起止两个色块，切回纯色只清渐变保留原色', () => {
    expect(editor).toContain('aria-label="渐变起点色"');
    expect(editor).toContain('aria-label="渐变终点色"');
    expect(editor).toContain('onChange({ colorGradient: undefined })');
    expect(editor).toContain('colorGradient: undefined');
    // 起点默认取当前纯色，非法时回退到纸张墨色
    expect(editor).toContain('from: normalizeWallColor(color) ?? fallbackColor');
  });

  it('方向与颜色规格复用随心贴共享定义，不另写一套', () => {
    expect(editor).toContain("from '../../shared/wall.ts'");
    expect(editor).toContain('normalizeWallGradient(gradient)');
    expect(editor).toContain('WALL_GRADIENT_DEFAULT_TO');
  });
});

describe('影集文字渐变：三处 HTML 渲染一致', () => {
  it('编辑画布按元素 colorGradient 渲染渐变文字', () => {
    expect(editor).toContain('wallGradientCss(element.colorGradient)');
    expect(editor).toContain('WebkitBackgroundClip: \'text\'');
    expect(editor).toContain('backgroundClip: \'text\'');
  });

  it('书架卡片 / 封面预览（AlbumCover）同源渲染渐变', () => {
    expect(cover).toContain('wallGradientCss(block.colorGradient)');
    expect(cover).toContain('WebkitBackgroundClip: \'text\'');
    expect(cover).toContain('backgroundClip: \'text\'');
  });

  it('阅读器同源渲染渐变，纯色仍回退纸张墨色', () => {
    expect(reader).toContain('wallGradientCss(block.colorGradient)');
    expect(reader).toContain('WebkitBackgroundClip: \'text\'');
    expect(reader).toContain('backgroundClip: \'text\'');
    expect(reader).toContain("block.color ?? paper.ink");
  });

  it('四处渲染都读取同一个 colorGradient 字段', () => {
    expect(editor).toContain('element.colorGradient');
    expect(cover).toContain('block.colorGradient');
    expect(reader).toContain('block.colorGradient');
    expect(pdf).toContain('normalizeWallGradient(tb.colorGradient)');
  });

  it('PDF 逐字取色近似渐变，无渐变时保留原来的整段绘制', () => {
    expect(pdf).toContain('wallGradientColorAt');
    expect(pdf).toContain('for (const ch of Array.from(content))');
    expect(pdf).toContain('const gradientColors = new Map');
    // 无渐变分支与修复前一致：仍是整段 drawText + 加粗重描
    expect(pdf).toContain('page.drawText(content, { x, y, size, font: drawFont, color: ink });');
  });
});

describe('影集文字渐变：右栏收缩样式', () => {
  it('方向下拉与两个色块不会撑出横向滚动', () => {
    expect(css).toMatch(/\.layout-gradient-direction\s*\{[^}]*width:\s*100%[^}]*min-width:\s*0/s);
    expect(css).toMatch(/\.layout-gradient-colors\s*\{[^}]*minmax\(0,\s*1fr\)/s);
    expect(css).toMatch(/\.layout-gradient-swatch\s*\{[^}]*min-width:\s*0/s);
  });
});
