import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (rel: string) => readFileSync(new URL(`../../src/client/${rel}`, import.meta.url), 'utf8');

const wallPage = read('pages/WallPage.tsx');
const wallCss = read('styles/wall.css');

describe('随心贴：工具栏图形', () => {
  it('头部有工具栏入口，能选矩形、圆形、箭头', () => {
    expect(wallPage).toContain('工具栏');
    expect(wallPage).toContain("SHAPE_LABELS: Record<WallShapeKind, string> = { rect: '矩形', circle: '圆形', arrow: '箭头' }");
    expect(wallPage).toMatch(/\['rect', 'circle', 'arrow'\] as WallShapeKind\[\]/);
    expect(wallPage).toContain('按住拖动绘制');
  });

  it('选中工具后在墙面拖动即可落成独立物件', () => {
    expect(wallPage).toMatch(/const beginDraw = \(event: ReactPointerEvent<HTMLDivElement>, kind: WallShapeKind\)/);
    expect(wallPage).toMatch(/type: 'shape'/);
    expect(wallPage).toMatch(/mutateItems\(\(prev\) => \[\.\.\.prev, item\]\)/);
    expect(wallPage).toContain('is-drawing');
  });

  it('图形与便签/拍立得/贴纸同处 wall-world，共用缩放平移', () => {
    const world = wallPage.slice(wallPage.indexOf('className="wall-world"'), wallPage.indexOf('className="wall-view-tools"'));
    expect(world).toContain("item.type === 'shape'");
    expect(world).toContain("item.type === 'sticker'");
    expect(world).toContain("item.type === 'note'");
    expect(world).toContain('translate(-50%, -50%) rotate(${item.rotation}deg)');
  });

  it('图形用 SVG 矢量绘制，缩放旋转后仍然锐利', () => {
    expect(wallPage).toContain('shapeRendering="geometricPrecision"');
    expect(wallPage).toContain('preserveAspectRatio="none"');
    expect(wallPage).toContain('<ellipse');
    expect(wallPage).toContain('<rect');
    expect(wallPage).toContain('viewBox={`0 0 ${w} ${h}`}');
    expect(wallPage).toContain('const headLength');
    expect(wallPage).toMatch(/d=\{`M \$\{w - pad\} \$\{h \/ 2\} L \$\{w - headLength\}/);
    expect(wallCss).toMatch(/\.wall-shape-svg\s*\{[^}]*width: 100%/);
  });

  it('拖右下角改变图形宽高，箭头随宽高改起点终点', () => {
    expect(wallPage).toMatch(/className="wall-shape-resize"/);
    expect(wallPage).toMatch(/WALL_SHAPE_BASE \* item\.scale \* \(item\.width \?\? 1\)/);
    expect(wallPage).toContain("entry.type === 'shape' && item.type === 'shape'");
  });

  it('边框色与填充色分开用现有选色盘，填充可开关，线宽可调', () => {
    expect(wallPage).toMatch(/label="边框颜色"[\s\S]{0,180}strokeColor/);
    expect(wallPage).toMatch(/label="填充颜色"[\s\S]{0,160}fillColor/);
    expect(wallPage).toContain('填充内部');
    expect(wallPage).toMatch(/checked=\{selected\.fillEnabled\}/);
    expect(wallPage).toMatch(/线宽 <em>\{selected\.lineWidth\.toFixed\(1\)\}<\/em>/);
    expect(wallPage).toContain('clampWallLineWidth(Number(event.target.value))');
  });

  it('图形可整圈旋转与调层级；便签/拍立得仍是 ±15°', () => {
    expect(wallPage).toMatch(/selected\.type === 'sticker' \|\| selected\.type === 'shape'/);
    expect(wallPage).toContain('min={-180}');
    expect(wallPage).toContain('max={180}');
    expect(wallPage).toContain('min={-15}');
    expect(wallPage).toContain('max={15}');
    expect(wallPage).toContain('置于上层');
    expect(wallPage).toContain('从墙上取下');
  });

  it('现有便签、拍立得、贴纸的渲染与样式没有被替换', () => {
    expect(wallPage).toContain('wall-note-resize');
    expect(wallPage).toContain('wall-polaroid-resize');
    expect(wallPage).toContain('wall-sticker-resize');
    expect(wallCss).toContain('.wall-sticker {');
    expect(wallCss).toContain('.wall-note-resize {');
  });
});
