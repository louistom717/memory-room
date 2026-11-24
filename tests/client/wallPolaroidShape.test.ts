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
    expect(wallPage).toMatch(/resizeWallPolaroidFromDrag\(item, screenX, screenY/);
    expect(rule(wallCss, '.wall-polaroid-handle\\.is-n')).toMatch(/cursor: ns-resize/);
    expect(rule(wallCss, '.wall-polaroid-handle\\.is-e')).toMatch(/cursor: ew-resize/);
    expect(rule(wallCss, '.wall-polaroid-handle\\.is-nw')).toMatch(/cursor: nwse-resize/);
  });

  it('旋转后按相纸本地坐标计算拖动，而不是仍按 0° 的屏幕方向', () => {
    expect(wallPage).toMatch(/resizeWallPolaroidFromDrag\(item, screenX, screenY, \{/);
    expect(wallPage).toMatch(/unit,/);
    expect(wallPage).toMatch(/wallWidth: wallWidth \* zoom,/);
    expect(wallPage).toMatch(/wallHeight: wallHeight \* zoom,/);
    expect(wallPage).toMatch(/x: shaped\.x, y: shaped\.y, width: shaped\.width, height: shaped\.height/);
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

  it('文字字号像日期一样用滑块加输入框调节，倍率写回墙面数据', () => {
    expect(wallPage).toContain('label="文字字号"');
    expect(wallPage).toMatch(/value=\{selected\.captionSize\}/);
    expect(wallPage).toMatch(/normalizePolaroidCaptionSize/);
    expect(wallPage).toMatch(/updateSelected\(\{ captionSize \}/);
    expect(wallPage).toContain('polaroidCaptionFontSize(item.scale, item.captionSize)');
    expect(wallPage).toMatch(/type="number"/);
  });

  it('照片四周留白由四边各自的留白决定，不再固定贴住上边', () => {
    expect(wallPage).toMatch(/const insets = polaroidPhotoInsets\(item\)/);
    expect(wallPage).toMatch(/top: `\$\{insets\.top\}px`/);
    expect(wallPage).toMatch(/right: `\$\{insets\.right\}px`/);
    expect(wallPage).toMatch(/bottom: `\$\{insets\.bottom\}px`/);
    expect(wallPage).toMatch(/left: `\$\{insets\.left\}px`/);
    // 检查栏里上、右、下、左各有一条留白滑块，分别写回各自的字段
    for (const key of ['photoPadTop', 'photoPadRight', 'photoPadBottom', 'photoPadLeft']) {
      expect(wallPage).toContain(key);
    }
    expect(wallPage).toContain('照片留白');
    expect(wallPage).toMatch(/normalizePolaroidPhotoPad\(selected\[field\.key\], field\.fallback\)/);
    // 画面区改成绝对定位，由四边留白直接控制位置
    expect(rule(wallCss, '.wall-polaroid-photo')).toMatch(/position: absolute/);
    // 画面在留白框里居中：比例不一致时多出来的空间左右均分，不会一边宽一边窄
    expect(rule(wallCss, '.wall-polaroid-photo img')).toMatch(/object-fit:\s*contain/);
    expect(rule(wallCss, '.wall-polaroid-photo img')).toMatch(/object-position:\s*center\b/);
    expect(rule(wallCss, '.wall-polaroid-photo img')).not.toMatch(/object-position:\s*center top/);
    expect(rule(wallCss, '.wall-polaroid')).toMatch(/padding: 0/);
  });
});
