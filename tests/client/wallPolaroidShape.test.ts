import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const wallPage = readFileSync(new URL('../../src/client/pages/WallPage.tsx', import.meta.url), 'utf8');
const wallCss = readFileSync(new URL('../../src/client/styles/wall.css', import.meta.url), 'utf8');

describe('拍立得按照片比例完整显示', () => {
  it('相纸不再固定正方形，也不再裁切照片', () => {
    expect(wallCss).not.toMatch(/aspect-ratio:\s*1\s*\/\s*1/);
    expect(wallCss).not.toMatch(/object-fit:\s*cover/);
    expect(wallCss).toMatch(/\.wall-polaroid-photo img\s*\{[^}]*object-fit:\s*contain/);
  });

  it('新贴的拍立得按照片原始比例算相纸形状', () => {
    expect(wallPage).toMatch(/\.\.\.polaroidShapeFor\(photo\.width, photo\.height\)/);
  });

  it('拖动右下角改变相纸宽高，尺寸来自已保存的 width / height', () => {
    expect(wallPage).toMatch(/width: `\$\{WALL_POLAROID_BASE \* item\.scale \* \(item\.width \?\? 1\)\}px`/);
    expect(wallPage).toMatch(/height: `\$\{WALL_POLAROID_BASE \* item\.scale \* \(item\.height \?\? 1\)\}px`/);
    expect(wallPage).toMatch(/className="wall-polaroid-resize"/);
    expect(wallPage).toMatch(/onPointerDown=\{\(event\) => beginResize\(event, item\)\}/);
    expect(wallPage).toMatch(/entry\.type === 'polaroid' && item\.type === 'polaroid'/);
    expect(wallCss).toMatch(/\.wall-polaroid-resize\s*\{[^}]*cursor:\s*nwse-resize/);
  });

  it('底部那行字可以选字体，字体库与影集、便签共用 FontPicker', () => {
    expect(wallPage).toMatch(/<FontPicker\s+value=\{selected\.captionFont \?\? 'serif'\}/);
    expect(wallPage).toMatch(/onChange=\{\(captionFont\) => updateSelected\(\{ captionFont \}/);
    expect(wallPage).toMatch(/fontFamily: fontStack\(item\.captionFont \?\? 'serif'\)/);
  });
});
