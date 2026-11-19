import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const editor = readFileSync(new URL('../../src/client/pages/AlbumEditor.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

describe('影集编辑器布局：按参考图重排', () => {
  it('页面缩略图区只露出前六页，多余页面在区域内滚轮查看', () => {
    expect(css).toMatch(/\.layout-pages\s*\{[^}]*max-height:\s*186px/s);
    expect(css).toMatch(/\.layout-pages\s*\{[^}]*overflow-y:\s*auto/s);
    expect(css).toMatch(/\.layout-pages\s*\{[^}]*overscroll-behavior:\s*contain/s);
  });

  it('照片库占满左栏剩余高度，与右侧预览等高', () => {
    expect(css).toMatch(/\.layout-studio\s*\{[^}]*align-items:\s*stretch/s);
    expect(css).toMatch(/\.layout-photo-field\s*\{[^}]*flex:\s*1 1 auto/s);
    expect(css).toMatch(/\.layout-photo-picker\s*\{[^}]*overflow-y:\s*auto/s);
  });

  it('文字内容、字体、字号与颜色移到右侧预览下方，按 3 → 5 → 6 排列', () => {
    const canvasFoot = editor.indexOf('layout-canvas-foot');
    const inspector = editor.indexOf('layout-inspector layout-inspector-inline');
    expect(canvasFoot).toBeGreaterThan(-1);
    expect(inspector).toBeGreaterThan(canvasFoot);
    const text = editor.indexOf('layout-inspect-text');
    const font = editor.indexOf('layout-inspect-font');
    const style = editor.indexOf('layout-inspect-style');
    expect(text).toBeGreaterThan(inspector);
    expect(font).toBeGreaterThan(text);
    expect(style).toBeGreaterThan(font);
    expect(css).toMatch(/\.layout-inspector-inline\s*\{[^}]*grid-template-columns/s);
  });

  it('正文/标题的 4 号框已删除', () => {
    expect(editor).not.toContain("{ role: 'body' }");
    expect(editor).not.toContain("{ role: 'title' }");
  });
});
