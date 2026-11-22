import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (rel: string) => readFileSync(new URL(`../../src/client/${rel}`, import.meta.url), 'utf8');

const wallPage = read('pages/WallPage.tsx');
const wallCss = read('styles/wall.css');
const baseCss = read('styles/base.css');

describe('随心贴：拍立得日期字体与字号', () => {
  it('字体按钮直接展示数字示例，字形差异一眼可见', () => {
    expect(wallPage).toContain('wall-date-font-sample');
    expect(wallPage).toContain('2026.11.22');
    expect(wallPage).toContain('wall-date-font-label');
    // 示例文字单独套用预设字体，标签仍用界面字体
    expect(wallPage).toMatch(/wall-date-font-sample[\s\S]{0,120}fontStack\(preset\.id\)/);
    expect(wallCss).toContain('.wall-date-font-sample');
  });

  it('日期字号可用滑块调节，输入框可继续放大且不设上限', () => {
    expect(wallPage).toContain('WALL_POLAROID_DATE_SIZE_MIN');
    expect(wallPage).toContain('WALL_POLAROID_DATE_SIZE_SLIDER_MAX');
    expect(wallPage).toContain('type="number"');
    expect(wallPage).toContain('normalizePolaroidDateSize');
    expect(wallCss).toContain('.wall-date-size');
  });

  it('日期渲染使用字号倍率，缺省倍率时保持旧版大小', () => {
    expect(wallPage).toContain('polaroidDateFontSize(item.scale, item.dateSize)');
    expect(wallPage).toContain('value={selected.dateSize}');
    expect(wallPage).toContain('updateSelected({ dateSize }');
  });

  it('当前日期字体都通过本地 @font-face 提供，旧版字体保留回显', () => {
    for (const family of [
      'MRArchivoBlack',
      'MRPoppins',
      'MRBarlowCondensed',
      'MRRighteous',
      'MRLibreBaskervilleItalic',
      'MRPermanentMarker',
      'MRSpecialElite',
      'MRPlayfairDisplay',
      'MRPoiretOne',
      'MRRockSalt',
    ]) {
      expect(baseCss).toContain(`font-family: '${family}'`);
    }
    for (const file of [
      'ArchivoBlack-Regular.ttf',
      'Poppins-Regular.ttf',
      'BarlowCondensed-Regular.ttf',
      'Righteous-Regular.ttf',
      'LibreBaskerville-Italic.ttf',
      'PermanentMarker-Regular.ttf',
      'SpecialElite-Regular.ttf',
      'PlayfairDisplay.ttf',
      'PoiretOne-Regular.ttf',
      'RockSalt-Regular.ttf',
    ]) {
      expect(baseCss).toContain(`/fonts/ofl/${file}`);
    }
    expect(baseCss).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com/);
  });
});
