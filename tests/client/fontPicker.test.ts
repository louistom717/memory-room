import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const picker = readFileSync(new URL('../../src/client/components/FontPicker.tsx', import.meta.url), 'utf8');
const editor = readFileSync(new URL('../../src/client/pages/AlbumEditor.tsx', import.meta.url), 'utf8');
const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');
const cover = readFileSync(new URL('../../src/client/components/AlbumCover.tsx', import.meta.url), 'utf8');
const pdf = readFileSync(new URL('../../src/server/media/pdf.ts', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/base.css', import.meta.url), 'utf8');

describe('全局字体：本机优先、缺失回退', () => {
  it('下拉按中英文分组，未安装条目有明确标注', () => {
    expect(picker).toContain('<optgroup label="中文字体">');
    expect(picker).toContain('<optgroup label="英文字体">');
    expect(picker).toContain('（本机未安装）');
    expect(picker).toContain('isFontInstalled(font.id, measure)');
    expect(picker).not.toContain('@font-face');
  });

  it('封面文字与内页文字都按字体栈渲染', () => {
    expect(editor).toContain('fontFamily: fontStack(element.fontFamily ?? typo.titleFont)');
    expect(reader).toContain('fontFamily: fontStack(block.fontFamily ?? album.typography.titleFont)');
    expect(cover).toContain('fontFamily: fontStack(block.fontFamily ?? \'serif\')');
  });

  it('编辑器可选择内置字体，并保留衬线/无衬线快捷项', () => {
    expect(editor).toContain('<FontPicker');
    expect(editor).toContain("{ fontFamily: 'serif' }");
    expect(editor).toContain("{ fontFamily: 'sans' }");
  });

  it('PDF 导出嵌入本机实际字体，缺失时按衬线/无衬线回退', () => {
    expect(pdf).toContain('createFontResolver()');
    expect(pdf).toContain('doc.embedFont(await readFile(file), { subset: false })');
    expect(pdf).toContain('fontFallback(family)');
  });

  it('字体下拉有统一外观', () => {
    expect(css).toMatch(/\.font-select\s*\{/);
  });
});
