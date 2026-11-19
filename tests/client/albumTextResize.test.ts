import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const editor = readFileSync(new URL('../../src/client/pages/AlbumEditor.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');
const pdf = readFileSync(new URL('../../src/server/media/pdf.ts', import.meta.url), 'utf8');

describe('排版手势与文本框形状', () => {
  it('照片与文字都有四个角的缩放把手', () => {
    expect(editor).toContain("const resizeHandles: ResizeCorner[] = ['nw', 'ne', 'sw', 'se'];");
    expect(editor).toContain('data-corner={corner}');
    for (const corner of ['nw', 'ne', 'sw', 'se']) {
      expect(css).toContain(`.layout-resize[data-corner='${corner}']`);
    }
  });

  it('照片四角等比缩放，文字框自由改宽高', () => {
    expect(editor).toContain('resizePhotoBoxAnchored(');
    expect(editor).toContain('resizeTextBox(');
    expect(editor).toContain("if (resize.kind === 'text')");
  });

  it('文字在框内自动换行，阅读页与排版页同一规则', () => {
    expect(css).toMatch(/\.layout-text\s*\{[^}]*word-break:\s*break-word/s);
    expect(css).toMatch(/\.layout-text\s*\{[^}]*overflow-wrap:\s*anywhere/s);
    expect(css).toMatch(/\.reader-text\s*\{[^}]*word-break:\s*break-word/s);
    expect(css).toMatch(/\.album-cover-art \.cover-text\s*\{[^}]*word-break:\s*break-word/s);
  });

  it('PDF 文字也以文本框下边缘为界，与阅读页一致', () => {
    expect(pdf).toContain('const boxBottom = H - (tb.y + tb.h) * H;');
    expect(pdf).toContain('if (ty < boxBottom) break;');
  });
});
