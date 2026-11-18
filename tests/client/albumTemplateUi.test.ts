import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const editor = readFileSync(new URL('../../src/client/pages/AlbumEditor.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  return match?.[1] ?? '';
}

function sliceBetween(source: string, start: string, end: string): string {
  const from = source.indexOf(start);
  expect(from, `找不到起点 ${start}`).toBeGreaterThanOrEqual(0);
  const to = source.indexOf(end, from + start.length);
  expect(to, `找不到终点 ${end}`).toBeGreaterThan(from);
  return source.slice(from, to);
}

describe('内页模板：单页切换', () => {
  it('排版页提供四种模板与自由排版选项', () => {
    expect(editor).toContain('PAGE_TEMPLATE_IDS.map');
    expect(editor).toContain('PAGE_TEMPLATES[templateId].label');
    expect(editor).toContain('本页版式');
    expect(editor).toContain('自由排版');
    expect(editor).toContain('onClick={() => setPageTemplate(templateId)}');
    expect(editor).toContain("onClick={() => setPageTemplate('free')}");
  });

  it('切换模板时整页重新摆放，不改内容', () => {
    const fn = sliceBetween(editor, 'const setPageTemplate =', 'const resetLayout');
    expect(fn).toContain('applyPageTemplate(page, template)');
    expect(fn).toContain('index === layoutPageIndex');
    // 封面不参与模板切换
    expect(fn).toContain('if (layoutPageIndex === 0) return;');
  });

  it('模板页不能手动拖动与缩放，自由排版才可以', () => {
    expect(editor).toContain("if (activeTemplate !== 'free') return;");
    expect(editor).toContain("activeTemplate === 'free' ? (");
    expect(editor).toContain("normalizePageTemplate(layoutPages?.[layoutPageIndex]?.template)");
    expect(editor).toContain("layoutPageIndex === 0 ? 'free' :");
    expect(editor).toContain('template-${activeTemplate}');
    expect(rule('.layout-canvas:not(.template-free) .layout-el')).toMatch(/cursor:\s*default/);
  });

  it('往模板页加照片或文字后自动按模板重排', () => {
    for (const anchor of ['const addPhotoToPage =', 'const addTextToPage =']) {
      const fn = sliceBetween(editor, anchor, anchor.startsWith('const addPhotoToPage') ? 'const addTextToPage' : 'const updateSpineText');
      expect(fn).toContain('const next = { ...page, elements: [...page.elements, element] };');
      expect(fn).toContain("return template === 'free' ? next : applyPageTemplate(next, template);");
    }
  });

  it('文字页与空白页带各自的模板标记', () => {
    expect(editor).toContain("template: 'text'");
    expect(editor).toContain("applyPageTemplate(");
    expect(editor).toContain("template: 'free', elements: []");
  });

  it('页缩略框显示当前模板，便于辨认', () => {
    expect(editor).toContain('pageTemplateLabel(index === 0 ?');
    expect(editor).toContain('function pageTemplateLabel');
  });
});

describe('内页模板：保留自由排版能力', () => {
  it('自由排版仍可一页多图、加文字、排序与插入页', () => {
    expect(editor).toContain('const addPhotoToPage');
    expect(editor).toContain('const addTextToPage');
    expect(editor).toContain('const reorderPage');
    expect(editor).toContain('insertAt(pages, at, page)');
    expect(editor).toContain('layout-photo-picker');
  });

  it('封面保持自由编辑，不显示内页模板选择', () => {
    expect(editor).toContain('{layoutPageIndex > 0 && (');
  });
});
