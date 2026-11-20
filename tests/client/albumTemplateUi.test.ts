import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const editor = readFileSync(new URL('../../src/client/pages/AlbumEditor.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

function sliceBetween(source: string, start: string, end: string): string {
  const from = source.indexOf(start);
  expect(from, `找不到起点 ${start}`).toBeGreaterThanOrEqual(0);
  const to = source.indexOf(end, from + start.length);
  expect(to, `找不到终点 ${end}`).toBeGreaterThan(from);
  return source.slice(from, to);
}

describe('排版步骤：页面一律自由排版', () => {
  it('「本页版式」区块已删除', () => {
    expect(editor).not.toContain('本页版式');
    expect(editor).not.toContain('PAGE_TEMPLATE_IDS');
    expect(editor).not.toContain('PAGE_TEMPLATES');
    expect(editor).not.toContain('setPageTemplate');
    expect(editor).not.toContain('applyPageTemplate');
  });

  it('当前页模板恒为自由排版，所有元素都可拖动与缩放', () => {
    expect(editor).toContain("const activeTemplate: AlbumPageTemplate = 'free';");
    expect(editor).not.toContain("if (activeTemplate !== 'free') return;");
    const drag = sliceBetween(editor, 'const startDrag =', 'const onDragMove');
    expect(drag).not.toContain('activeTemplate');
    const resize = sliceBetween(editor, 'const startResize =', 'const onResizeMove');
    expect(resize).not.toContain('activeTemplate');
    // 选中元素直接出现四角手柄，不再区分模板页
    expect(editor).toContain('{selectedElementId === element.id');
    expect(editor).not.toContain("activeTemplate === 'free' ? (");
    expect(css).not.toContain('.layout-canvas:not(.template-free)');
  });

  it('往本页加照片或文字只追加元素，不按模板重排', () => {
    for (const anchor of ['const addPhotoToPage =', 'const addTextToPage =']) {
      const fn = sliceBetween(
        editor,
        anchor,
        anchor.startsWith('const addPhotoToPage') ? 'const addTextToPage' : 'const addTextOnlyPage',
      );
      expect(fn).toContain('elements: [...page.elements, element]');
      expect(fn).not.toContain('applyPageTemplate');
      expect(fn).not.toContain('normalizePageTemplate');
    }
  });

  it('文字页与空白页都按自由排版保存', () => {
    expect(editor).toContain("template: 'free', elements: [text]");
    expect(editor).toContain("template: 'free', elements: []");
    expect(editor).not.toContain("template: 'text'");
  });

  it('页缩略框统一标注自由排版，不再显示模板名', () => {
    expect(editor).toContain('自由排版 ·');
    expect(editor).not.toContain('pageTemplateLabel');
  });
});

describe('自由排版仍保留的能力', () => {
  it('仍可一页多图、加文字、排序与插入页', () => {
    expect(editor).toContain('const addPhotoToPage');
    expect(editor).toContain('const addTextToPage');
    expect(editor).toContain('const reorderPage');
    expect(editor).toContain('insertAt(pages, at, page)');
    expect(editor).toContain('layout-photo-picker');
  });
});
