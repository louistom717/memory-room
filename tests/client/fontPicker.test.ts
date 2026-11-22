import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const picker = readFileSync(new URL('../../src/client/components/FontPicker.tsx', import.meta.url), 'utf8');
const editor = readFileSync(new URL('../../src/client/pages/AlbumEditor.tsx', import.meta.url), 'utf8');
const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');
const cover = readFileSync(new URL('../../src/client/components/AlbumCover.tsx', import.meta.url), 'utf8');
const fonts = readFileSync(new URL('../../src/shared/fonts.ts', import.meta.url), 'utf8');
const pdf = readFileSync(new URL('../../src/server/media/pdf.ts', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/base.css', import.meta.url), 'utf8');
const albumsCss = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

describe('全局字体：内置打包、本机优先、缺失回退', () => {
  it('下拉按中英文分组，未安装条目有明确标注', () => {
    expect(picker).toContain('className="font-picker-group">中文字体');
    expect(picker).toContain('className="font-picker-group">英文字体');
    expect(picker).toContain('fontPickerItems');
    expect(picker).toContain('isFontInstalled(font.id, measure)');
    expect(fonts).toContain('（本机未安装）');
    expect(picker).not.toContain('@font-face');
    // 原生 select 的 option 不能可靠套字体，改用自绘列表
    expect(picker).not.toContain('<option');
    expect(picker).toContain('role="listbox"');
    expect(picker).toContain('role="option"');
  });

  it('每个选项直接用自身字体渲染预览', () => {
    expect(picker).toContain('style={{ fontFamily: fontStack(item.id) }}');
    expect(picker).toContain('font-picker-label');
    expect(picker).toContain('font-picker-sample');
    expect(picker).toContain('fontFamily: fontStack(value || \'serif\')');
    expect(albumsCss).toMatch(/\.font-picker-option\s*\{/);
    expect(albumsCss).toMatch(/\.font-picker-menu\s*\{/);
  });

  it('打包字体常亮可选，映射到的商业字体条目也不再禁用', () => {
    expect(picker).toContain('disabled={item.disabled}');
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
    expect(editor).toContain("applyFontFamily(selectedElement.id, 'serif')");
    expect(editor).toContain("applyFontFamily(selectedElement.id, 'sans')");
  });

  it('PDF 导出优先嵌入打包字体，其余嵌入本机实际字体', () => {
    expect(pdf).toContain('bundledFontFile(family)');
    expect(pdf).toContain('findFontFile(fontDirs, bundled)');
    expect(pdf).toContain('resolveFontDirs()');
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

  it('九款打包字体各自使用独立的 @font-face 族名与 300–800 字重范围', () => {
    for (const family of [
      'MRInter',
      'MRJost',
      'MREBGaramond',
      'MRLibreCaslonText',
      'MRArchivo',
      'MRSourceSans3',
      'MRLibreBodoni',
      'MRRoboto',
      'MRNunitoSans',
    ]) {
      expect(css).toContain(`font-family: '${family}'`);
    }
    expect(css.match(/font-weight: 300 800;/g)).toHaveLength(9);
  });
});
