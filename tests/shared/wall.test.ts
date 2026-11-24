import { describe, expect, it } from 'vitest';
import {
  PAPER_COLORS,
  WALLPAPER_KEYS,
  WALL_MAX_CUSTOM_PAPERS,
  WALL_MAX_ZOOM,
  WALL_MIN_SIZE,
  WALL_MIN_ZOOM,
  WALL_PAN_START_PX,
  clampTilt,
  clampPaperOpacity,
  clampWallLineWidth,
  clampWallScale,
  clampWallShape,
  clampWallZoom,
  defaultShapeVertices,
  inkForPaper,
  isWallPolygonKind,
  keepWallSelection,
  moveShapeVertex,
  moveTrapezoidBase,
  nextWallPlacement,
  normalizePaperColor,
  normalizePaperImage,
  normalizeCustomPapers,
  normalizeShapeRotation,
  normalizeShapePoints,
  normalizeShapeVertices,
  normalizeWallColor,
  normalizeWallPoint,
  normalizeStickerRotation,
  normalizeWallpaper,
  panWallView,
  patchWallNote,
  polaroidShapeFor,
  resizeWallShape,
  shapeVertexCount,
  upsertWallNote,
  wallBackdropVars,
  wallViewportCenter,
  zoomWallView,
  zBottom,
  zTop,
} from '../../src/shared/wall.ts';
import type { Note } from '../../src/shared/types.ts';

const note = (id: string, text: string): Note => ({
  id,
  text,
  createdAt: '2025-08-01T10:00:00.000Z',
  updatedAt: '2025-08-01T10:00:00.000Z',
  photoIds: [],
  sourceModule: 'wall',
  calendarReminder: null,
});

describe('随心贴墙面数学与纸色', () => {
  it('三套墙纸，未知值退回默认软木墙', () => {
    expect(WALLPAPER_KEYS).toEqual(['cork', 'linen', 'dusk']);
    expect(normalizeWallpaper('linen')).toBe('linen');
    expect(normalizeWallpaper('dusk')).toBe('dusk');
    expect(normalizeWallpaper('gold')).toBe('cork');
    expect(normalizeWallpaper(undefined)).toBe('cork');
  });

  it('尺寸不设上下限，只保证大于 0；倾斜夹在 ±15°，坐标无限延伸不夹取', () => {
    expect(clampWallScale(0.0005)).toBe(0.0005);
    expect(clampWallScale(0.01)).toBe(0.01);
    expect(clampWallScale(9)).toBe(9);
    expect(clampWallScale(1000)).toBe(1000);
    expect(clampWallScale(0)).toBe(WALL_MIN_SIZE);
    expect(clampWallScale(-2)).toBe(WALL_MIN_SIZE);
    expect(clampWallScale(Number.NaN)).toBe(1);
    expect(clampWallScale(0.73456)).toBe(0.7346);

    expect(clampTilt(90)).toBe(15);
    expect(clampTilt(-90)).toBe(-15);
    expect(clampTilt(Number.NaN)).toBe(0);
    expect(clampTilt(2.46)).toBe(2.5);

    // 无限画布：首屏之外的坐标原样保留，拖多远都不会被夹回
    expect(normalizeWallPoint(-1)).toBe(-1);
    expect(normalizeWallPoint(2)).toBe(2);
    expect(normalizeWallPoint(-99)).toBe(-99);
    expect(normalizeWallPoint(999.12345678)).toBe(999.1235);
    expect(normalizeWallPoint(0.123456)).toBe(0.1235);
    // 只有非数字才退回 fallback
    expect(normalizeWallPoint(Number.NaN)).toBe(0.5);
    expect(normalizeWallPoint(Number.POSITIVE_INFINITY, -2)).toBe(-2);
  });

  it('纸色只接受预设，墨色随纸色明暗自适应', () => {
    const allowed = PAPER_COLORS.map((color) => color.value);
    expect(normalizePaperColor(allowed[2])).toBe(allowed[2]);
    expect(normalizePaperColor('#000000')).toBe(allowed[0]);
    expect(inkForPaper('#f3e7c9')).toBe('#3a322a');
    expect(inkForPaper('#2c2c2c')).toBe('#f7f2e8');
  });

  it('自定义便签纸：图片 id 只接受非空字符串，纸库去重且最多 12 张', () => {
    expect(normalizePaperImage('p-1')).toBe('p-1');
    expect(normalizePaperImage('')).toBeNull();
    expect(normalizePaperImage(null)).toBeNull();
    expect(normalizePaperImage(42)).toBeNull();

    expect(normalizeCustomPapers(['p-1', 'p-1', '', 3, 'p-2'])).toEqual(['p-1', 'p-2']);
    expect(normalizeCustomPapers(undefined)).toEqual([]);
    expect(normalizeCustomPapers('p-1')).toEqual([]);
    const many = Array.from({ length: 20 }, (_, index) => `p-${index}`);
    expect(normalizeCustomPapers(many)).toHaveLength(WALL_MAX_CUSTOM_PAPERS);
    expect(normalizeCustomPapers(many)[0]).toBe('p-0');
  });

  it('背景层拿到与便签层同一套缩放/平移参数', () => {
    expect(wallBackdropVars({ zoom: 1, panX: 0, panY: 0 })).toEqual({
      '--wall-zoom': 1,
      '--wall-pan-x': '0px',
      '--wall-pan-y': '0px',
    });
    expect(wallBackdropVars({ zoom: 2.3456, panX: 12.3456, panY: -8.2 })).toEqual({
      '--wall-zoom': 2.346,
      '--wall-pan-x': '12.35px',
      '--wall-pan-y': '-8.2px',
    });
    // 缩放沿用视图的 5%～800% 限制，非法值退回默认
    expect(wallBackdropVars({ zoom: 99, panX: 1, panY: 1 })['--wall-zoom']).toBe(8);
    expect(wallBackdropVars({ zoom: 0.01, panX: 1, panY: 1 })['--wall-zoom']).toBe(0.05);
    expect(wallBackdropVars({ zoom: Number.NaN, panX: Number.NaN, panY: Number.NaN })).toEqual({
      '--wall-zoom': 1,
      '--wall-pan-x': '0px',
      '--wall-pan-y': '0px',
    });
  });

  it('视口中心换算成世界坐标：拖到远处时仍返回眼前的位置，不做夹取', () => {
    expect(wallViewportCenter({ zoom: 1, panX: 0, panY: 0 }, 800, 600)).toEqual({ x: 0.5, y: 0.5 });
    // 向右平移 200px：视口中心对应世界内更靠左的位置
    expect(wallViewportCenter({ zoom: 1, panX: 200, panY: 0 }, 800, 600).x).toBeCloseTo(0.25, 4);
    // 缩放 2 倍时，画面中心落在世界坐标的一半处
    expect(wallViewportCenter({ zoom: 2, panX: 0, panY: 0 }, 800, 600)).toEqual({ x: 0.25, y: 0.25 });
    // 向左上远距离拖动后，中心已在首屏之外；不夹取，保证新贴的东西仍在眼前
    const far = wallViewportCenter({ zoom: 1, panX: -2400, panY: -600 }, 800, 600);
    expect(far.x).toBeCloseTo(3.5, 4);
    expect(far.y).toBeCloseTo(1.5, 4);
    // 画布还没量出尺寸时退回首屏中心，避免落点变成 0 或 NaN
    expect(wallViewportCenter({ zoom: 1, panX: 120, panY: 0 }, 0, 0)).toEqual({ x: 0.5, y: 0.5 });
  });

  it('新贴物品落在视口中心，连续贴时轻微错开、不夹回墙上首屏', () => {
    // 用户已把内容布置到远处：新贴的东西按这个落点出现，不会回到原点附近
    const origin = { x: 2.4, y: -1.7 };
    const first = nextWallPlacement([], undefined, origin);
    expect(first.x).toBe(2.4);
    expect(first.y).toBe(-1.7);
    expect(Math.abs(first.rotation)).toBeLessThanOrEqual(15);

    const placed = [{ x: first.x, y: first.y }];
    const second = nextWallPlacement(placed, undefined, origin);
    // 同一个视口中心再贴一张：轻微错开，不会完全叠住看不见
    expect(second.x).toBeGreaterThan(origin.x);
    expect(second.y).toBeGreaterThan(origin.y);
    expect(second.x - origin.x).toBeLessThan(0.2);
    expect(second.y - origin.y).toBeLessThan(0.2);
    expect(placed).not.toContainEqual({ x: second.x, y: second.y });
  });

  it('层级取最大与最小值', () => {
    const items = [
      { zIndex: 4 },
      { zIndex: -2 },
      { zIndex: 9 },
    ];
    expect(zTop(items)).toBe(9);
    expect(zBottom(items)).toBe(-2);
    expect(zTop([])).toBe(0);
    expect(zBottom([])).toBe(0);
  });

  it('新写的便签会立即并入本地与缓存列表，且不会重复', () => {
    const old = note('old', '旧便签');
    const fresh = note('fresh', '刚写的内容');
    const merged = upsertWallNote([old], fresh);
    expect(merged.map((entry) => entry.id)).toEqual(['fresh', 'old']);

    const again = upsertWallNote(merged, fresh);
    expect(again.map((entry) => entry.id)).toEqual(['fresh', 'old']);
    expect(again.find((entry) => entry.id === 'fresh')?.text).toBe('刚写的内容');
  });

  it('拖动把手改变便签形状：宽高独立，可任意放缩但必须大于 0', () => {
    expect(clampWallShape(Number.NaN)).toBe(1);
    expect(clampWallShape(0.0005)).toBe(0.0005);
    expect(clampWallShape(0.01)).toBe(0.01);
    expect(clampWallShape(9)).toBe(9);
    expect(clampWallShape(1000)).toBe(1000);
    expect(clampWallShape(0)).toBe(WALL_MIN_SIZE);
    expect(clampWallShape(-1)).toBe(WALL_MIN_SIZE);
    expect(clampWallShape(1.55556)).toBe(1.5556);

    expect(resizeWallShape(1, 1, 0.5, -0.25)).toEqual({ width: 1.5, height: 0.75 });
    // 拖过头也不会出现 0 或负数，松手后停在极小正值
    expect(resizeWallShape(1, 1, 10, -10)).toEqual({
      width: 11,
      height: WALL_MIN_SIZE,
    });
    expect(resizeWallShape(1, 1, -5, -5)).toEqual({
      width: WALL_MIN_SIZE,
      height: WALL_MIN_SIZE,
    });
  });

  it('在右侧信息栏改便签正文：只替换目标便签并刷新更新时间', () => {
    const first = note('a', '原来的字');
    const second = note('b', '另一张便签');
    const now = '2026-11-18T05:00:00.000Z';
    const next = patchWallNote([first, second], 'a', { text: '改过的内容' }, now);
    expect(next).toHaveLength(2);
    expect(next[0].text).toBe('改过的内容');
    expect(next[0].updatedAt).toBe(now);
    expect(next[0].createdAt).toBe(first.createdAt);
    expect(next[1]).toBe(second);
    expect(patchWallNote([first], 'missing', { text: 'x' }, now)[0]).toBe(first);
  });

  it('滚轮缩放墙面：范围 5%～800%，缩放锚点下的墙面位置保持不动', () => {
    expect(WALL_MIN_ZOOM).toBe(0.05);
    expect(WALL_MAX_ZOOM).toBe(8);
    expect(clampWallZoom(0.01)).toBe(0.05);
    expect(clampWallZoom(0.25)).toBe(0.25);
    expect(clampWallZoom(2.8)).toBe(2.8);
    expect(clampWallZoom(9)).toBe(8);
    expect(clampWallZoom(Number.NaN)).toBe(1);

    const start = { zoom: 1, panX: 0, panY: 0 };
    const focused = zoomWallView(start, 2, 120, 80);
    expect(focused.zoom).toBe(2);
    // 锚点 (120, 80) 在缩放前后对应同一个墙面点：世界坐标 = (锚点 - pan) / zoom
    expect((120 - focused.panX) / focused.zoom).toBeCloseTo(120, 6);
    expect((80 - focused.panY) / focused.zoom).toBeCloseTo(80, 6);

    const back = zoomWallView(focused, 1, 120, 80);
    expect(back.zoom).toBe(1);
    expect(back.panX).toBeCloseTo(0, 6);
    expect(back.panY).toBeCloseTo(0, 6);

    expect(zoomWallView(start, 99, 0, 0).zoom).toBe(WALL_MAX_ZOOM);
  });

  it('拖动背景墙：平移量跟随指针位移，缩放不变，起拖阈值足够小', () => {
    expect(WALL_PAN_START_PX).toBeLessThanOrEqual(4);
    const start = { zoom: 1.5, panX: 10, panY: -4 };
    expect(panWallView(start, 30, 20)).toEqual({ zoom: 1.5, panX: 40, panY: 16 });
    expect(panWallView(start, 0.333, -0.337)).toEqual({ zoom: 1.5, panX: 10.33, panY: -4.34 });
    // 异常位移不会把墙面平移成 NaN
    expect(panWallView(start, Number.NaN, 5)).toEqual({ zoom: 1.5, panX: 10, panY: 1 });
  });
});

describe('贴纸整圈旋转', () => {
  it('整圈任意角度都可设，统一归一化到 (-180, 180]', () => {
    expect(normalizeStickerRotation(0)).toBe(0);
    expect(normalizeStickerRotation(90)).toBe(90);
    expect(normalizeStickerRotation(180)).toBe(180);
    expect(normalizeStickerRotation(270)).toBe(-90);
    expect(normalizeStickerRotation(359.9)).toBe(-0.1);
    expect(normalizeStickerRotation(360)).toBe(0);
    expect(normalizeStickerRotation(450)).toBe(90);
    expect(normalizeStickerRotation(-90)).toBe(-90);
    expect(normalizeStickerRotation(-180)).toBe(180);
    expect(normalizeStickerRotation(-270)).toBe(90);
    expect(normalizeStickerRotation(-360)).toBe(0);
    expect(normalizeStickerRotation(-450)).toBe(-90);
  });

  it('跨 180° 与 ±180° 边界时走近路，不累加成大角度', () => {
    expect(normalizeStickerRotation(181)).toBe(-179);
    expect(normalizeStickerRotation(-181)).toBe(179);
    expect(normalizeStickerRotation(179.9)).toBe(179.9);
    expect(normalizeStickerRotation(-179.9)).toBe(-179.9);
    expect(normalizeStickerRotation(539)).toBe(179);
    expect(normalizeStickerRotation(-539)).toBe(-179);
    // 同一朝向永远落到同一个值
    expect(normalizeStickerRotation(370)).toBe(normalizeStickerRotation(10));
    expect(normalizeStickerRotation(-370)).toBe(normalizeStickerRotation(-10));
  });

  it('旧数据的轻微角度原样保留，整圈角度不会被改写', () => {
    for (const angle of [-15, -12.3, -3, 0, 4.5, 15, 90, -90, 179]) {
      expect(normalizeStickerRotation(angle)).toBe(angle);
    }
  });

  it('非法角度退回 0', () => {
    expect(normalizeStickerRotation(Number.NaN)).toBe(0);
    expect(normalizeStickerRotation(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('自定义便签纸透明度', () => {
  it('夹在 0～1，非法值退回 0.55', () => {
    expect(clampPaperOpacity(0.3)).toBe(0.3);
    expect(clampPaperOpacity(0)).toBe(0);
    expect(clampPaperOpacity(1)).toBe(1);
    expect(clampPaperOpacity(-2)).toBe(0);
    expect(clampPaperOpacity(9)).toBe(1);
    expect(clampPaperOpacity(Number.NaN)).toBe(0.55);
  });
});

describe('右侧编辑面板的选中保持', () => {
  it('保存回灌时保留选中物件，物件没了才收起', () => {
    const items = [{ id: 'note-1' }, { id: 'sticker-1' }];
    expect(keepWallSelection('note-1', items)).toBe('note-1');
    expect(keepWallSelection('sticker-1', items)).toBe('sticker-1');
    expect(keepWallSelection('removed', items)).toBeNull();
    expect(keepWallSelection(null, items)).toBeNull();
  });
});

describe('直线与画笔轨迹', () => {
  it('至少两个 0～100 的点，越界、缺字段或点太少都判非法', () => {
    expect(normalizeShapePoints([{ x: 0, y: 0 }, { x: 100, y: 100 }])).toEqual([
      { x: 0, y: 0 },
      { x: 100, y: 100 },
    ]);
    expect(normalizeShapePoints([{ x: 0, y: 0 }])).toBeNull();
    expect(normalizeShapePoints([{ x: 0, y: 0 }, { x: 101, y: 50 }])).toBeNull();
    expect(normalizeShapePoints([{ x: 0, y: 0 }, { x: 50, y: -1 }])).toBeNull();
    expect(normalizeShapePoints([{ x: 0, y: 0 }, { y: 50 }])).toBeNull();
    expect(normalizeShapePoints('nope')).toBeNull();
  });
});

describe('三角形、四边形、梯形顶点', () => {
  it('默认顶点数量分别是 3、4、4，且都落在图形框内', () => {
    expect(shapeVertexCount('triangle')).toBe(3);
    expect(shapeVertexCount('quad')).toBe(4);
    expect(shapeVertexCount('trapezoid')).toBe(4);
    for (const kind of ['triangle', 'quad', 'trapezoid'] as const) {
      expect(isWallPolygonKind(kind)).toBe(true);
      const vertices = defaultShapeVertices(kind);
      expect(vertices).toHaveLength(shapeVertexCount(kind));
      for (const point of vertices) {
        expect(point.x).toBeGreaterThanOrEqual(0);
        expect(point.x).toBeLessThanOrEqual(100);
        expect(point.y).toBeGreaterThanOrEqual(0);
        expect(point.y).toBeLessThanOrEqual(100);
      }
    }
    expect(isWallPolygonKind('rect')).toBe(false);
    expect(isWallPolygonKind('brush')).toBe(false);
  });

  it('顶点允许拖出图形框，数量或坐标非法时判非法', () => {
    expect(
      normalizeShapeVertices(
        [
          { x: -40, y: 120 },
          { x: 150, y: -20 },
          { x: 50, y: 50 },
        ],
        3,
      ),
    ).toEqual([
      { x: -40, y: 120 },
      { x: 150, y: -20 },
      { x: 50, y: 50 },
    ]);
    expect(normalizeShapeVertices([{ x: 0, y: 0 }], 3)).toBeNull();
    expect(normalizeShapeVertices([{ x: 0, y: 0 }, { x: 50, y: 50 }, { x: 10 }], 3)).toBeNull();
    expect(
      normalizeShapeVertices(
        [
          { x: 0, y: 0 },
          { x: 10, y: 10 },
          { x: 600, y: 20 },
        ],
        3,
      ),
    ).toBeNull();
    expect(normalizeShapeVertices('nope', 4)).toBeNull();
  });

  it('三角形拖动一个顶点时，对边（另外两个顶点）保持不动', () => {
    const origin = defaultShapeVertices('triangle');
    const next = moveShapeVertex(origin, 0, 10, 20);
    expect(next[0]).toEqual({ x: 10, y: 20 });
    expect(next[1]).toEqual(origin[1]);
    expect(next[2]).toEqual(origin[2]);
  });

  it('梯形拖动一条底边时整条边平移，另一条底边不动且两底保持平行', () => {
    const origin = defaultShapeVertices('trapezoid');
    const next = moveTrapezoidBase(origin, 1, 12, 8);
    expect(next[0]).toEqual({ x: origin[0].x + 12, y: origin[0].y + 8 });
    expect(next[1]).toEqual({ x: origin[1].x + 12, y: origin[1].y + 8 });
    expect(next[2]).toEqual(origin[2]);
    expect(next[3]).toEqual(origin[3]);
    // 两条底边的方向向量仍然共线（叉积为 0）
    const top = { x: next[1].x - next[0].x, y: next[1].y - next[0].y };
    const bottom = { x: next[3].x - next[2].x, y: next[3].y - next[2].y };
    expect(top.x * bottom.y - top.y * bottom.x).toBe(0);
  });
});

describe('工具栏图形样式', () => {
  it('颜色只接受 #rrggbb，并统一成小写', () => {
    expect(normalizeWallColor('#A1B2C3')).toBe('#a1b2c3');
    expect(normalizeWallColor('  #ffffff ')).toBe('#ffffff');
    expect(normalizeWallColor('red')).toBeNull();
    expect(normalizeWallColor('#12345')).toBeNull();
    expect(normalizeWallColor('#gggggg')).toBeNull();
    expect(normalizeWallColor(123)).toBeNull();
  });

  it('线宽夹在 1～24，非法值退回默认', () => {
    expect(clampWallLineWidth(3)).toBe(3);
    expect(clampWallLineWidth(0)).toBe(1);
    expect(clampWallLineWidth(99)).toBe(24);
    expect(clampWallLineWidth(Number.NaN)).toBe(3);
  });

  it('图形与贴纸共用整圈旋转规则', () => {
    expect(normalizeShapeRotation(270)).toBe(-90);
    expect(normalizeShapeRotation(-180)).toBe(180);
    expect(normalizeShapeRotation(370)).toBe(10);
  });
});

describe('拍立得相纸形状', () => {
  const innerWidth = 140; // 158 - 左右各 9
  const frameChrome = 50; // 上下留白 + 底部写字区

  it('新贴拍立得的相纸画面区正好是照片比例，完整显示不裁切', () => {
    const landscape = polaroidShapeFor(4000, 3000);
    expect(landscape.width).toBe(1);
    const areaRatio = (landscape.height * 158 - frameChrome) / innerWidth;
    expect(areaRatio).toBeCloseTo(0.75, 2);

    const portrait = polaroidShapeFor(3000, 4000);
    expect(portrait.height).toBeGreaterThan(1);
    const portraitRatio = (portrait.height * 158 - frameChrome) / innerWidth;
    expect(portraitRatio).toBeCloseTo(4 / 3, 2);
  });

  it('照片尺寸缺失或非法时退回正方形比例', () => {
    expect(polaroidShapeFor(0, 0)).toEqual(polaroidShapeFor(1, 1));
    expect(polaroidShapeFor(Number.NaN, -5)).toEqual(polaroidShapeFor(1, 1));
  });

  it('拖动右下角后宽高独立变化，并夹在允许范围内', () => {
    const start = polaroidShapeFor(4000, 3000);
    const wider = resizeWallShape(start.width, start.height, 0.4, 0.2);
    expect(wider.width).toBeCloseTo(start.width + 0.4, 2);
    expect(wider.height).toBeCloseTo(start.height + 0.2, 2);
    expect(resizeWallShape(1, 1, 9, 9)).toEqual({ width: 10, height: 10 });
  });
});

describe('便签字体', () => {
  it('字体与加粗通过右侧信息栏补丁更新，未设置的旧便签保持原样', () => {
    const notes = [note('a', '旧便签')];
    const patched = patchWallNote(notes, 'a', { fontFamily: 'inter', bold: true }, '2026-01-01T00:00:00.000Z');
    expect(patched[0].fontFamily).toBe('inter');
    expect(patched[0].bold).toBe(true);
    expect(patched[0].updatedAt).toBe('2026-01-01T00:00:00.000Z');
    expect(notes[0].fontFamily).toBeUndefined();
  });
});
