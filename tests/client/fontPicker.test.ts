import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const picker = readFileSync(new URL('../../src/client/components/FontPicker.tsx', import.meta.url), 'utf8');
const editor = readFileSync(new URL('../../src/client/pages/AlbumEditor.tsx', import.meta.url), 'utf8');
const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');
const cover = readFileSync(new URL('../../src/client/components/AlbumCover.tsx', import.meta.url), 'utf8');
const fonts = readFileSync(new URL('../../src/shared/fonts.ts', import.meta.url), 'utf8');
const pdf = readFileSync(new URL('../../src/server/media/pdf.ts', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/base.css', import.meta.url), 'utf8');

describe('全局字体：内置打包、本机优先、缺失回退', () => {
  it('下拉按中英文分组，未安装条目有明确标注', () => {
    expect(picker).toContain('<optgroup label="中文字体">');
    expect(picker).toContain('<optgroup label="英文字体">');
    expect(picker).toContain('fontPickerItems');
    expect(picker).toContain('isFontInstalled(font.id, measure)');
    expect(fonts).toContain('（本机未安装）');
    expect(picker).not.toContain('@font-face');
  });

  it('打包字体常亮可选，映射到的商业字体条目也不再禁用', () => {
    expect(picker).toContain('disabled={font.disabled}');
    expect(fonts).toContain('（内置）');
    expect(fonts).toContain('（内置 ${alias.label}）');
    expect(fonts).toContain('disabled: !has');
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

  it('PDF 导出优先嵌入打包字体，其余嵌入本机实际字体', () => {
    expect(pdf).toContain('bundledFontFile(family)');
    expect(pdf).toContain('path.join(FONT_DIR, ...bundled.split(\'/\'))');
    expect(pdf).toContain('createFontResolver()');
    expect(pdf).toContain('doc.embedFont(await readFile(file), { subset: false })');
    expect(pdf).toContain('fontFallback(family)');
  });

  it('九款打包字体全部本地自托管，CSS 不引用在线字体服务', () => {
    for (const file of [
      'Inter',
      'Jost',
      'EBGaramond',
      'LibreCaslonText',
      'Archivo',
      'SourceSans3',
      'LibreBodoni',
      'Roboto',
      'NunitoSans',
    ]) {
      expect(css).toContain(`url('/fonts/ofl/${file}.ttf')`);
    }
    expect(css).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com|use\.typekit\.net|fonts\.bunny\.net/);
    expect(css).not.toMatch(/@import\s+(url\()?["']?https?:/);
  });

  it('字体下拉有统一外观', () => {
    expect(css).toMatch(/\.font-select\s*\{/);
  });
});
