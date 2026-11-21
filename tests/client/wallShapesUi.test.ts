import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (rel: string) => readFileSync(new URL(`../../src/client/${rel}`, import.meta.url), 'utf8');

const wallPage = read('pages/WallPage.tsx');
const wallCss = read('styles/wall.css');

describe('随心贴：工具栏图形', () => {
  it('头部有工具栏入口，能选矩形、圆形、箭头、直线、画笔、三角形、四边形、梯形', () => {
    expect(wallPage).toContain('工具栏');
    for (const label of ['矩形', '圆形', '箭头', '直线', '画笔', '三角形', '四边形', '梯形']) {
      expect(wallPage).toContain(`${label}`);
    }
    expect(wallPage).toMatch(
      /\['rect', 'circle', 'arrow', 'line', 'brush', 'triangle', 'quad', 'trapezoid'\] as WallShapeKind\[\]/,
    );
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
    // 直线与画笔走同一条矢量轨迹
    expect(wallPage).toContain("(shape === 'line' || shape === 'brush') && points");
    expect(wallPage).toContain('const trail');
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
    expect(wallPage).toContain("'粗细'");
    expect(wallPage).toContain('selected.lineWidth.toFixed(1)');
    expect(wallPage).toContain('clampWallLineWidth(Number(event.target.value))');
  });

  it('直线与画笔只提供颜色和粗细，不出现填充选项', () => {
    expect(wallPage).toMatch(
      /selected\.shape === 'rect' \|\|[\s\S]{0,120}isWallPolygonKind\(selected\.shape\) \? \(/,
    );
    expect(wallPage).toContain("const isStroke = kind === 'line' || kind === 'brush'");
    expect(wallPage).toContain('pointsInBox(trail, box)');
    expect(wallPage).toContain('WALL_MAX_SHAPE_POINTS');
  });

  it('三角形、四边形、梯形用多边形顶点渲染，选中后可拖动顶点', () => {
    expect(wallPage).toContain('<polygon');
    expect(wallPage).toContain('const beginVertexDrag');
    expect(wallPage).toContain('wall-shape-vertex');
    expect(wallPage).toContain('wall-shape-vertex ${');
    expect(wallPage).toContain('moveShapeVertex(origin, index');
    expect(wallPage).toContain('moveTrapezoidBase(origin, index');
    expect(wallPage).toContain('顶点可以拖到图形框外');
    expect(wallCss).toMatch(/\.wall-shape-vertex\s*\{/);
  });

  it('选中任何图形都能在右侧切换实线/虚线', () => {
    expect(wallPage).toContain('线型');
    expect(wallPage).toContain('实线');
    expect(wallPage).toContain('虚线');
    expect(wallPage).toContain("lineStyle === 'dashed' ? `${stroke * 4} ${stroke * 3}` : undefined");
    expect(wallPage).toMatch(/strokeDasharray=\{dashArray\}/);
    expect(wallPage).toContain("updateSelected({ lineStyle: 'dashed' } as Partial<WallItem>)");
    expect(wallCss).toMatch(/\.wall-line-styles button\s*\{/);
  });

  it('墙面缩放不为 100% 时，绘制预览与落地尺寸一致（不重复乘 zoom）', () => {
    expect(wallPage).toContain('const draggedWidth = box.width * rect.width;');
    expect(wallPage).toContain('const draggedHeight = box.height * rect.height;');
    expect(wallPage).not.toContain('box.width * rect.width * zoom');
    expect(wallPage).not.toContain('box.height * rect.height * zoom');
    expect(wallPage).not.toContain('Math.max(32, draggedWidth)');
    expect(wallPage).toContain(
      'const widthPx = dragged ? Math.max(draggedWidth, rect.width * 0.01) : fallback[0]',
    );
    // 预览同样以 1% 为最小尺寸，两边对齐
    expect(wallPage).toContain('Math.max(shapeDraft.width, 0.01)');
  });

  it('图形、便签、拍立得都可整圈旋转与调层级', () => {
    expect(wallPage).toContain('min={-180}');
    expect(wallPage).toContain('max={180}');
    expect(wallPage).toContain('旋转 <em>{selected.rotation.toFixed(1)}°</em>');
    expect(wallPage).not.toContain('min={-15}');
    expect(wallPage).not.toContain('max={15}');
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
