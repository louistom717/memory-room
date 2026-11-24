import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const wallPage = readFileSync(new URL('../../src/client/pages/WallPage.tsx', import.meta.url), 'utf8');
const wallCss = readFileSync(new URL('../../src/client/styles/wall.css', import.meta.url), 'utf8');

function rule(css: string, selector: string): string {
  const match = css.match(new RegExp(`${selector}\\s*\\{([\\s\\S]*?)\\}`));
  return match ? match[1] : '';
}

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

describe('拍立得八向缩放、文字拖动旋转与显示开关', () => {
  it('四条边与四个角都渲染把手，边只改一边，角同时改宽高', () => {
    expect(wallPage).toMatch(/WALL_RESIZE_HANDLES\.map\(\(handle\) =>/);
    expect(wallPage).toMatch(/className=\{`wall-polaroid-handle is-\$\{handle\}`\}/);
    expect(wallPage).toMatch(/beginResize\(event, item, handle\)/);
    // 右下角沿用原来的把手，默认按 'se' 处理
    expect(wallPage).toMatch(/beginResize = \(\s*event: ReactPointerEvent<HTMLElement>,\s*item: WallItem,\s*handle: WallResizeHandle = 'se',?\s*\)/);
    expect(wallPage).toMatch(/resizeWallByHandle\(originWidth, originHeight, localX, localY, handle\)/);
    expect(rule(wallCss, '.wall-polaroid-handle\\.is-n')).toMatch(/cursor: ns-resize/);
    expect(rule(wallCss, '.wall-polaroid-handle\\.is-e')).toMatch(/cursor: ew-resize/);
    expect(rule(wallCss, '.wall-polaroid-handle\\.is-nw')).toMatch(/cursor: nwse-resize/);
  });

  it('旋转后按相纸本地坐标计算拖动，而不是仍按 0° 的屏幕方向', () => {
    expect(wallPage).toMatch(/const rad = \(\(item\.rotation \|\| 0\) \* Math\.PI\) \/ 180;/);
    expect(wallPage).toMatch(/const localX = \(screenX \* cos \+ screenY \* sin\) \/ unit;/);
    expect(wallPage).toMatch(/const localY = \(-screenX \* sin \+ screenY \* cos\) \/ unit;/);
    // 中心位移再旋回屏幕方向，才能锁住对边
    expect(wallPage).toMatch(/const screenShiftX = shiftPxX \* cos - shiftPxY \* sin;/);
    expect(wallPage).toMatch(/const screenShiftY = shiftPxX \* sin \+ shiftPxY \* cos;/);
    expect(wallPage).toMatch(/x: normalizeWallPoint\(item\.x \+ dx\)/);
    expect(wallPage).toMatch(/y: normalizeWallPoint\(item\.y \+ dy\)/);
  });

  it('日期与底部文字都能从画布上直接拖动，拖动方向跟随相纸旋转', () => {
    expect(wallPage).toMatch(/beginPolaroidTextDrag\(event, item, 'date'\)/);
    expect(wallPage).toMatch(/beginPolaroidTextDrag\(event, item, 'caption'\)/);
    expect(wallPage).toMatch(/captionX: clampPolaroidDatePosition\(originX \+ dx, defaultX\)/);
    expect(wallPage).toMatch(/captionY: clampPolaroidDatePosition\(originY \+ dy, defaultY\)/);
    expect(wallPage).toMatch(/dateX: clampPolaroidDatePosition\(originX \+ dx, defaultX\)/);
  });

  it('日期与底部文字都能旋转，角度保存在墙面数据里', () => {
    expect(wallPage).toMatch(/transform: `translate\(-50%, -50%\) rotate\(\$\{item\.captionRotation \?\? 0\}deg\)`/);
    expect(wallPage).toMatch(/transform: `translate\(-50%, -50%\) rotate\(\$\{item\.dateRotation \?\? 0\}deg\)`/);
    expect(wallPage).toMatch(/captionRotation: Number\(event\.target\.value\)/);
    expect(wallPage).toMatch(/dateRotation: Number\(event\.target\.value\)/);
    expect(wallPage).toMatch(/文字角度/);
    expect(wallPage).toMatch(/日期角度/);
  });

  it('「显示文字」开关关闭或没写内容时，不渲染占位字样', () => {
    expect(wallPage).toMatch(/checked=\{selected\.showCaption !== false\}/);
    expect(wallPage).toMatch(/显示文字/);
    expect(wallPage).toMatch(/item\.showCaption === false \|\| !caption/);
    expect(wallPage).not.toContain('写一行字…');
    expect(wallPage).not.toContain('照片不在了');
    expect(rule(wallCss, '.wall-polaroid figcaption')).toMatch(/cursor: move/);
  });
});
