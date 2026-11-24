import type {
  Note,
  Photo,
  Wall,
  WallGradientDirection,
  WallItem,
  WallPolaroidTexture,
  WallShapeKind,
  WallShapePoint,
  WallState,
  WallTextGradient,
} from './types.ts';

/** 三套墙纸（PRD 5.4：墙纸与材质可更换，换后已贴物品位置不变） */
export const WALLPAPERS = {
  cork: { label: '软木墙', hint: '细碎木屑与暖光，像书桌前的墙' },
  linen: { label: '亚麻布', hint: '米色织物纹理，安静不抢东西' },
  dusk: { label: '暮色墙', hint: '灰蓝的傍晚，拍立得最显色' },
} as const;

export type WallpaperKey = keyof typeof WALLPAPERS;
export const WALLPAPER_KEYS = Object.keys(WALLPAPERS) as WallpaperKey[];

export const PAPER_COLORS = [
  { value: '#f3e7c9', label: '米黄' },
  { value: '#f6d8d2', label: '浅粉' },
  { value: '#dfe8dc', label: '豆绿' },
  { value: '#e2e6f0', label: '雾蓝' },
  { value: '#f0e3ef', label: '藕紫' },
];

/**
 * 便签坐标：0～1 对应首屏，向四周无限延伸，没有边界。
 * 这里只挡住非数字并把精度收到 4 位小数，不做任何夹取——拖多远都原样保留。
 */
export function normalizeWallPoint(value: number, fallback = 0.5): number {
  const n = Number.isFinite(value) ? value : fallback;
  return Math.round(n * 10000) / 10000;
}

/**
 * 保存回灌墙面数据时保留当前选中项。
 * 只有选中物件已经不在墙上（被删掉或换了墙面）时才收起右侧编辑面板。
 */
export function keepWallSelection<T extends { id: string }>(
  selectedId: string | null,
  items: readonly T[],
): string | null {
  return selectedId && items.some((item) => item.id === selectedId) ? selectedId : null;
}

/** 物件旋转上限不再用于墙面旋转，保留给旧逻辑兼容 */
export const WALL_MAX_TILT = 15;
export const WALL_MAX_ITEMS = 120;
export const WALL_DEFAULT_SCALE = 1;
/** 尺寸不设上下限，只保留一个极小正值兜底，避免 0/负数把元素画坏 */
export const WALL_MIN_SIZE = 0.0001;

/** 便签纸基准边长（px），实际宽高 = 基准 × scale × width/height */
export const WALL_NOTE_BASE = 150;

/** 独立文本框的基准尺寸与默认字号，宽高按倍数缩放。 */
export const WALL_TEXT_BASE = 200;
export const WALL_TEXT_DEFAULT_WIDTH = 1;
export const WALL_TEXT_DEFAULT_HEIGHT = 0.5;
export const WALL_TEXT_DEFAULT_FONT_SIZE = 18;
/** 界面滑块的常规最小字号；数字输入框可以手填更小的正数。 */
export const WALL_TEXT_MIN_FONT_SIZE = 10;
/** 滑块常规上限；需要更大时用输入框，服务端不设上限。 */
export const WALL_TEXT_FONT_SIZE_SLIDER_MAX = 200;
export const WALL_TEXT_MAX_LENGTH = 500;
export const WALL_TEXT_DEFAULT_COLOR = '#3a322a';

/**
 * 文本框字号归一化：缺省、非数字、0 与负数回退到 18，
 * 其余正数原样保留（四舍五入到整数），不夹上限。
 */
export function normalizeWallTextFontSize(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return WALL_TEXT_DEFAULT_FONT_SIZE;
  const rounded = Math.round(n);
  return rounded > 0 ? rounded : WALL_TEXT_DEFAULT_FONT_SIZE;
}
export const WALL_POLAROID_BASE = 158;
/** 墙上贴纸的基准边长（px），实际宽高 = 基准 × scale × width/height */
export const WALL_STICKER_BASE = 160;
/** 工具栏绘制的图形（矩形/圆形/箭头）的基准边长（px） */
export const WALL_SHAPE_BASE = 160;
export const WALL_SHAPE_STROKE = '#3a322a';
export const WALL_SHAPE_FILL = '#c1743c';
export const WALL_DEFAULT_LINE_WIDTH = 3;
export const WALL_MIN_LINE_WIDTH = 1;
export const WALL_MAX_LINE_WIDTH = 24;
/** 画笔轨迹最多保留的点数，避免异常数据撑爆墙面文件 */
export const WALL_MAX_SHAPE_POINTS = 1200;

/** 背景墙缩放范围 5%～800% */
export const WALL_MIN_ZOOM = 0.05;
export const WALL_MAX_ZOOM = 8;
/** 墙面平移的起拖阈值（像素）：移动超过它立刻开始平移，不用长按等待 */
export const WALL_PAN_START_PX = 4;

export function normalizeWallpaper(value: unknown): WallpaperKey {
  return WALLPAPER_KEYS.includes(value as WallpaperKey) ? (value as WallpaperKey) : 'cork';
}

export function normalizePaperColor(value: unknown): string {
  return PAPER_COLORS.some((color) => color.value === value) ? (value as string) : PAPER_COLORS[0].value;
}

/** 自定义便签纸的图片默认透明度，保持原来的观感 */
export const WALL_PAPER_OPACITY_DEFAULT = 0.55;

/** 便签纸图片透明度夹在 0～1，保留两位小数。 */
export function clampPaperOpacity(value: number, fallback = WALL_PAPER_OPACITY_DEFAULT): number {
  const n = Number.isFinite(value) ? value : fallback;
  return Math.round(Math.min(1, Math.max(0, n)) * 100) / 100;
}

/** 自定义便签纸图片最多保留的张数 */
export const WALL_MAX_CUSTOM_PAPERS = 12;

/** 自定义便签纸的图片 id；缺省或非法时返回 null，表示使用纯色纸张 */
export function normalizePaperImage(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** 清理导入过的便签纸图片库：去重、丢掉非字符串，最多 12 张。 */
export function normalizeCustomPapers(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (typeof entry === 'string' && entry.length > 0) seen.add(entry);
    if (seen.size >= WALL_MAX_CUSTOM_PAPERS) break;
  }
  return [...seen];
}

/** 尺寸归一化：不设上下限，只保证大于 0；非法值退回 fallback。 */
function normalizeSize(value: number, fallback: number): number {
  const n = Number.isFinite(value) ? value : fallback;
  if (n <= 0) return WALL_MIN_SIZE;
  const rounded = Math.round(n * 10000) / 10000;
  return rounded > 0 ? rounded : WALL_MIN_SIZE;
}

/** 便签/贴纸的尺寸倍数：可任意放缩，只防 0 与负数。 */
export function clampWallScale(value: number, fallback = WALL_DEFAULT_SCALE): number {
  return normalizeSize(value, fallback);
}

export function clampTilt(value: number): number {
  const n = Number.isFinite(value) ? value : 0;
  return Math.round(Math.min(WALL_MAX_TILT, Math.max(-WALL_MAX_TILT, n)) * 10) / 10;
}

/**
 * 贴纸可以整圈旋转（便签、拍立得仍用 clampTilt 的 ±15° 倾斜）。
 * 归一化到 (-180, 180]，精度 0.1°：270° 记为 -90°，-180° 记为 180°，
 * 同一朝向永远只对应一个值，避免重启后角度越算越大。
 */
export function normalizeStickerRotation(value: number): number {
  const n = Number.isFinite(value) ? value : 0;
  const wrapped = (((n + 180) % 360) + 360) % 360 - 180;
  const rounded = Math.round(wrapped * 10) / 10;
  return rounded === -180 ? 180 : rounded;
}

/** 图形（矩形/圆形/箭头）和贴纸一样可以整圈旋转 */
export const normalizeShapeRotation = normalizeStickerRotation;

const WALL_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

/** 图形颜色只接受 #rrggbb；非法值返回 null，由调用方决定退回默认还是拒绝保存。 */
export function normalizeWallColor(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return WALL_COLOR_PATTERN.test(text) ? text.toLowerCase() : null;
}

/** 文字渐变方向：与右侧检查栏下拉顺序一致（四向、四角起、中心向外、四周向中心） */
export const WALL_GRADIENT_DIRECTIONS: readonly WallGradientDirection[] = [
  'to-left',
  'to-right',
  'to-top',
  'to-bottom',
  'from-top-left',
  'from-top-right',
  'from-bottom-right',
  'from-bottom-left',
  'from-center',
  'to-center',
];

export const WALL_GRADIENT_DIRECTION_LABELS: Record<WallGradientDirection, string> = {
  'to-left': '从右往左',
  'to-right': '从左往右',
  'to-top': '从下往上',
  'to-bottom': '从上往下',
  'from-top-left': '从左上角起',
  'from-top-right': '从右上角起',
  'from-bottom-right': '从右下角起',
  'from-bottom-left': '从左下角起',
  'from-center': '从中心向四周',
  'to-center': '从四周向中心',
};

/** 切到渐变时的默认终点色，靠近应用强调色，立刻能看到方向变化 */
export const WALL_GRADIENT_DEFAULT_TO = '#c9a986';
/** 拍立得日期的默认墨色，仅用于选色盘回显；未选色时仍走相纸上的 CSS 默认色 */
export const WALL_POLAROID_DATE_COLOR_DEFAULT = '#342a1e';

/** 线性渐变的 CSS 角度写法；中心两种方向单独用径向渐变处理 */
const WALL_GRADIENT_LINEAR: Partial<Record<WallGradientDirection, string>> = {
  'to-left': 'to left',
  'to-right': 'to right',
  'to-top': 'to top',
  'to-bottom': 'to bottom',
  'from-top-left': 'to bottom right',
  'from-top-right': 'to bottom left',
  'from-bottom-right': 'to top left',
  'from-bottom-left': 'to top right',
};

/** 校验文字渐变：方向必须在列表内，两个颜色都必须是 #rrggbb；否则返回 null。 */
export function normalizeWallGradient(value: unknown): WallTextGradient | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as { from?: unknown; to?: unknown; direction?: unknown };
  if (!WALL_GRADIENT_DIRECTIONS.includes(record.direction as WallGradientDirection)) return null;
  const from = normalizeWallColor(record.from);
  const to = normalizeWallColor(record.to);
  if (!from || !to) return null;
  return { from, to, direction: record.direction as WallGradientDirection };
}

/** 把文字渐变换成可直接用于 background-image 的 CSS 字符串；非法或缺省返回 undefined。 */
export function wallGradientCss(value: WallTextGradient | null | undefined): string | undefined {
  const gradient = normalizeWallGradient(value);
  if (!gradient) return undefined;
  const angle = WALL_GRADIENT_LINEAR[gradient.direction];
  if (angle) return `linear-gradient(${angle}, ${gradient.from}, ${gradient.to})`;
  // 从中心向四周：中心是起点色；从四周向中心：中心是终点色
  return gradient.direction === 'from-center'
    ? `radial-gradient(circle at center, ${gradient.from}, ${gradient.to})`
    : `radial-gradient(circle at center, ${gradient.to}, ${gradient.from})`;
}

/** 把 #rrggbb 拆成 0–255 的分量。 */
function hexChannels(hex: string): [number, number, number] {
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
}

/** 两个 #rrggbb 按 t（0–1）线性混合，输出小写 #rrggbb。 */
function mixHex(from: string, to: string, t: number): string {
  const a = hexChannels(from);
  const b = hexChannels(to);
  const channel = (index: number) => Math.round(a[index] + (b[index] - a[index]) * t);
  return `#${[0, 1, 2].map((index) => channel(index).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * 按 0–1 相对位置（左上原点、y 向下）取渐变颜色，供无法直接渲染渐变的 PDF 逐字近似。
 * aspect = 文本框宽 / 高，用于把 x 方向换算成像素比例（与 CSS 角点/径向一致的观感）。
 * 非法渐变返回 null；坐标夹到 0–1；返回小写 #rrggbb。
 */
export function wallGradientColorAt(
  value: WallTextGradient | null | undefined,
  x: number,
  y: number,
  aspect = 1,
): string | null {
  const gradient = normalizeWallGradient(value);
  if (!gradient) return null;
  const px = Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0.5;
  const py = Number.isFinite(y) ? Math.min(1, Math.max(0, y)) : 0.5;
  const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  let t: number;
  switch (gradient.direction) {
    case 'to-left':
      t = 1 - px;
      break;
    case 'to-right':
      t = px;
      break;
    case 'to-top':
      t = 1 - py;
      break;
    case 'to-bottom':
      t = py;
      break;
    case 'from-top-left':
    case 'from-top-right':
    case 'from-bottom-right':
    case 'from-bottom-left': {
      // 四角方向按 CSS 的做法投影到「起点 → 终点」的连线上，再用连线的半长归一化。
      const dx = px - 0.5;
      const dy = py - 0.5;
      const sx = gradient.direction === 'from-top-left' || gradient.direction === 'from-bottom-left' ? 1 : -1;
      const sy = gradient.direction === 'from-top-left' || gradient.direction === 'from-top-right' ? 1 : -1;
      t = 0.5 + (dx * sx * ratio + dy * sy) / (ratio * ratio + 1);
      break;
    }
    default: {
      // 径向：中心到角点的距离归一化；from-center 中心是起点色，to-center 中心是终点色。
      const dx = (px - 0.5) * ratio;
      const dy = py - 0.5;
      const distance = Math.sqrt(dx * dx + dy * dy) / (0.5 * Math.sqrt(ratio * ratio + 1));
      t = gradient.direction === 'from-center' ? distance : 1 - distance;
      break;
    }
  }
  return mixHex(gradient.from, gradient.to, Math.min(1, Math.max(0, t)));
}

/** 图形线宽夹在 1～24（基准尺寸下的像素）。 */
export function clampWallLineWidth(value: number, fallback = WALL_DEFAULT_LINE_WIDTH): number {
  const n = Number.isFinite(value) ? value : fallback;
  return Math.round(Math.min(WALL_MAX_LINE_WIDTH, Math.max(WALL_MIN_LINE_WIDTH, n)) * 10) / 10;
}

/** 校验直线/画笔轨迹：至少 2 个点，坐标必须在 0～100；非法时返回 null。 */
export function normalizeShapePoints(value: unknown): { x: number; y: number }[] | null {
  if (!Array.isArray(value) || value.length < 2 || value.length > WALL_MAX_SHAPE_POINTS) return null;
  const points: { x: number; y: number }[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') return null;
    const x = Number((entry as { x?: unknown }).x);
    const y = Number((entry as { y?: unknown }).y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (x < 0 || x > 100 || y < 0 || y > 100) return null;
    points.push({ x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 });
  }
  return points;
}

/** 可调顶点的多边形：三角形、四边形、梯形 */
export type WallPolygonKind = Extract<WallShapeKind, 'triangle' | 'quad' | 'trapezoid'>;

/** 顶点允许拖出图形框，这里只挡住异常数据 */
export const WALL_VERTEX_LIMIT = 500;

/** 新建多边形时的默认顶点，坐标相对图形框 0～100 */
export const WALL_POLYGON_VERTICES: Record<WallPolygonKind, WallShapePoint[]> = {
  triangle: [
    { x: 50, y: 2 },
    { x: 2, y: 98 },
    { x: 98, y: 98 },
  ],
  quad: [
    { x: 2, y: 2 },
    { x: 98, y: 2 },
    { x: 98, y: 98 },
    { x: 2, y: 98 },
  ],
  trapezoid: [
    { x: 30, y: 2 },
    { x: 70, y: 2 },
    { x: 98, y: 98 },
    { x: 2, y: 98 },
  ],
};

export function isWallPolygonKind(kind: WallShapeKind): kind is WallPolygonKind {
  return kind === 'triangle' || kind === 'quad' || kind === 'trapezoid';
}

/** 三角形 3 个顶点，四边形与梯形各 4 个 */
export function shapeVertexCount(kind: WallPolygonKind): number {
  return kind === 'triangle' ? 3 : 4;
}

export function defaultShapeVertices(kind: WallPolygonKind): WallShapePoint[] {
  return WALL_POLYGON_VERTICES[kind].map((point) => ({ ...point }));
}

const roundVertex = (value: number) => Math.round(value * 100) / 100;

/** 校验多边形顶点：数量必须匹配，坐标可出框但限制在安全范围内；非法返回 null。 */
export function normalizeShapeVertices(value: unknown, count: number): WallShapePoint[] | null {
  if (!Array.isArray(value) || value.length !== count) return null;
  const vertices: WallShapePoint[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') return null;
    const x = Number((entry as { x?: unknown }).x);
    const y = Number((entry as { y?: unknown }).y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (Math.abs(x) > WALL_VERTEX_LIMIT || Math.abs(y) > WALL_VERTEX_LIMIT) return null;
    vertices.push({ x: roundVertex(x), y: roundVertex(y) });
  }
  return vertices;
}

/** 三角形/四边形：只移动被拖的顶点，对边与其它顶点都不动。 */
export function moveShapeVertex(
  vertices: readonly WallShapePoint[],
  index: number,
  x: number,
  y: number,
): WallShapePoint[] {
  return vertices.map((point, i) =>
    i === index ? { x: roundVertex(x), y: roundVertex(y) } : { ...point },
  );
}

/**
 * 梯形：拖动某个顶点时整条底边一起平移，另一条底边不动。
 * 平移不改变方向，因此上下底始终保持平行。
 */
export function moveTrapezoidBase(
  vertices: readonly WallShapePoint[],
  index: number,
  dx: number,
  dy: number,
): WallShapePoint[] {
  const pair = index === 0 || index === 1 ? [0, 1] : [2, 3];
  return vertices.map((point, i) =>
    i === pair[0] || i === pair[1]
      ? { x: roundVertex(point.x + dx), y: roundVertex(point.y + dy) }
      : { ...point },
  );
}

/** 便签/图形宽高倍数：可任意放缩，只防 0 与负数。 */
export function clampWallShape(value: number, fallback = 1): number {
  return normalizeSize(value, fallback);
}

/** 拖动右下角把手时，按起点尺寸加位移得到新的宽高倍数。 */
export function resizeWallShape(
  width: number,
  height: number,
  dx: number,
  dy: number,
): { width: number; height: number } {
  return { width: clampWallShape(width + dx), height: clampWallShape(height + dy) };
}

/** 拍立得照片四周留白的默认值（相对相纸基准尺寸的 px） */
export const WALL_POLAROID_PAD = 9;
export const WALL_POLAROID_CAPTION = 32;

/** 上、右、下、左的默认留白：左右沿用同一宽度，下方多留一条写字的位置 */
export const WALL_POLAROID_PAD_DEFAULT = {
  top: WALL_POLAROID_PAD,
  right: WALL_POLAROID_PAD,
  bottom: WALL_POLAROID_CAPTION,
  left: WALL_POLAROID_PAD,
} as const;

/** 单边留白上限：最多占满相纸基准宽度，避免把照片挤到看不见 */
export const WALL_POLAROID_PAD_MAX = WALL_POLAROID_BASE;

export type WallPolaroidPhotoSide = 'top' | 'right' | 'bottom' | 'left';

/** 单边留白归一化：非法回退默认值，负数归零，超大夹到上限，保留一位小数 */
export function normalizePolaroidPhotoPad(value: unknown, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.min(WALL_POLAROID_PAD_MAX, Math.max(0, n)) * 10) / 10;
}

/**
 * 照片四边留白的渲染像素：横向跟随相纸宽度倍数，纵向跟随高度倍数，
 * 都再乘相纸缩放，保证缩放相纸时留白一起缩放，四边仍可各自不同。
 */
export function polaroidPhotoInsets(item: {
  scale?: number;
  width?: number;
  height?: number;
  photoPadTop?: number;
  photoPadRight?: number;
  photoPadBottom?: number;
  photoPadLeft?: number;
}): { top: number; right: number; bottom: number; left: number } {
  const scale =
    Number.isFinite(item.scale) && (item.scale as number) > 0 ? (item.scale as number) : 1;
  const unitX =
    scale * (Number.isFinite(item.width) && (item.width as number) > 0 ? (item.width as number) : 1);
  const unitY =
    scale * (Number.isFinite(item.height) && (item.height as number) > 0 ? (item.height as number) : 1);
  const px = (value: unknown, fallback: number, unit: number) =>
    Math.round(normalizePolaroidPhotoPad(value, fallback) * unit * 100) / 100;
  return {
    top: px(item.photoPadTop, WALL_POLAROID_PAD_DEFAULT.top, unitY),
    right: px(item.photoPadRight, WALL_POLAROID_PAD_DEFAULT.right, unitX),
    bottom: px(item.photoPadBottom, WALL_POLAROID_PAD_DEFAULT.bottom, unitY),
    left: px(item.photoPadLeft, WALL_POLAROID_PAD_DEFAULT.left, unitX),
  };
}

/** 拍立得相纸质感：哑光（默认）、绒面、微光泽、艺术纸 */
export const WALL_POLAROID_TEXTURES = ['matte', 'velvet', 'satin', 'art'] as const;

export const WALL_POLAROID_TEXTURE_LABELS: Record<WallPolaroidTexture, string> = {
  matte: '哑光',
  velvet: '绒面',
  satin: '微光泽',
  art: '艺术纸',
};

export const WALL_POLAROID_TEXTURE_DEFAULT: WallPolaroidTexture = 'matte';

/** 质感归一化：未知值回退哑光，保证旧数据与非法输入保持现有外观 */
export function normalizePolaroidTexture(value: unknown): WallPolaroidTexture {
  return WALL_POLAROID_TEXTURES.includes(value as WallPolaroidTexture)
    ? (value as WallPolaroidTexture)
    : WALL_POLAROID_TEXTURE_DEFAULT;
}

/**
 * 新贴拍立得的相纸形状：让画面区刚好等于照片原始比例，
 * 初始完整显示、不裁切，之后用户再拖动右下角改变大小与形状。
 */
export function polaroidShapeFor(
  photoWidth: number,
  photoHeight: number,
): { width: number; height: number } {
  const width = Number.isFinite(photoWidth) && photoWidth > 0 ? photoWidth : 1;
  const height = Number.isFinite(photoHeight) && photoHeight > 0 ? photoHeight : 1;
  const innerWidth = WALL_POLAROID_BASE - WALL_POLAROID_PAD * 2;
  const frameHeight = WALL_POLAROID_PAD * 2 + WALL_POLAROID_CAPTION + (innerWidth * height) / width;
  return { width: 1, height: clampWallShape(frameHeight / WALL_POLAROID_BASE) };
}

/**
 * 拍立得日期字体预设：按参考图的价格数字风格归并为六种差异明显的写法。
 * 上一版的复古打字/优雅衬线/装饰艺术/随性手写不再出现在选择器里，
 * 但字体映射仍保留，旧拍立得继续按原字体显示。
 */
export const WALL_POLAROID_DATE_FONTS = [
  { id: 'serif', label: '默认衬线' },
  { id: 'sans', label: '简洁无衬线' },
  { id: 'date-poster', label: '价格粗黑' },
  { id: 'date-geometric', label: '几何细体' },
  { id: 'date-condensed', label: '窄体科技' },
  { id: 'date-display', label: '展示宽体' },
  { id: 'date-italic', label: '优雅斜体' },
  { id: 'date-marker', label: '随性手写' },
] as const;

/** 日期默认落在相纸下方空白处，水平居中。 */
export const WALL_POLAROID_DATE_DEFAULT_X = 50;
export const WALL_POLAROID_DATE_DEFAULT_Y = 86;

/** 日期字号倍率：默认 1，保持旧版视觉不变。 */
export const WALL_POLAROID_DATE_SIZE_DEFAULT = 1;
/** 界面滑块允许缩到的最小倍率；输入框仍可手填更小的正数。 */
export const WALL_POLAROID_DATE_SIZE_MIN = 0.4;
/** 滑块常规上限；需要更大时用输入框，服务端不设上限。 */
export const WALL_POLAROID_DATE_SIZE_SLIDER_MAX = 5;

/**
 * 日期字号倍率归一化：缺省、非数字、0 与负数回退到 1，
 * 其余正数原样保留（最多三位小数），不夹上限。
 */
export function normalizePolaroidDateSize(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return WALL_POLAROID_DATE_SIZE_DEFAULT;
  const rounded = Math.round(n * 1000) / 1000;
  return rounded > 0 ? rounded : WALL_POLAROID_DATE_SIZE_DEFAULT;
}

/**
 * 相纸上的日期字号（px）：基准 11px 随相纸缩放，再乘字号倍率。
 * 默认倍率下与旧版 Math.max(9, 11 * scale) 完全一致。
 */
export function polaroidDateFontSize(scale: number, size?: number): number {
  const base = Math.max(9, 11 * (Number.isFinite(scale) ? scale : 1));
  return Math.round(base * normalizePolaroidDateSize(size) * 100) / 100;
}

/** 底部文字字号倍率：默认 1，非法值回退 1，服务端不设上限。 */
export const WALL_POLAROID_CAPTION_SIZE_DEFAULT = 1;

export function normalizePolaroidCaptionSize(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return WALL_POLAROID_CAPTION_SIZE_DEFAULT;
  const rounded = Math.round(n * 1000) / 1000;
  return rounded > 0 ? rounded : WALL_POLAROID_CAPTION_SIZE_DEFAULT;
}

/**
 * 相纸底部文字字号（px）：基准 12px 随相纸缩放，再乘字号倍率。
 * 默认倍率下与旧版固定 12px（再乘全局文字倍率前的值）一致。
 */
export function polaroidCaptionFontSize(scale: number, size?: number): number {
  const base = Math.max(9, 12 * (Number.isFinite(scale) ? scale : 1));
  return Math.round(base * normalizePolaroidCaptionSize(size) * 100) / 100;
}

/** 把 EXIF 的 2026-11-22 日期转成相纸上的 2026.11.22。 */
export function formatWallPolaroidDate(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  return match ? `${match[1]}.${match[2]}.${match[3]}` : null;
}

/** 用户手填日期统一成 YYYY.MM.DD；格式不对返回 null。 */
export function normalizeWallPolaroidDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const match = /^(\d{4})[.\-/](\d{2})[.\-/](\d{2})$/.exec(trimmed);
  if (!match) return null;
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${match[1]}.${match[2]}.${match[3]}`;
}

/** 日期位置夹在相纸内部 0～100。 */
export function clampPolaroidDatePosition(value: unknown, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.min(100, Math.max(0, n)) * 100) / 100;
}

/** 底部文字默认落在相纸下方空白处，水平居中。 */
export const WALL_POLAROID_CAPTION_DEFAULT_X = 50;
export const WALL_POLAROID_CAPTION_DEFAULT_Y = 92;

/** 拍立得的八个缩放把手：四条边只改对应的一边，四个角同时改宽高。 */
export const WALL_RESIZE_HANDLES = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const;
export type WallResizeHandle = (typeof WALL_RESIZE_HANDLES)[number];

/**
 * 把屏幕位移换算成相纸本地坐标后，按把手方向算出新的宽高与中心位移。
 * 中心位移 = 被拖动那条边的位移的一半，所以对边保持不动。
 */
export function resizeWallByHandle(
  width: number,
  height: number,
  localDx: number,
  localDy: number,
  handle: WallResizeHandle,
): { width: number; height: number; shiftX: number; shiftY: number } {
  const horizontal = handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0;
  const vertical = handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0;
  const dx = Number.isFinite(localDx) ? localDx : 0;
  const dy = Number.isFinite(localDy) ? localDy : 0;
  return {
    width: horizontal === 0 ? clampWallShape(width) : clampWallShape(width + horizontal * dx),
    height: vertical === 0 ? clampWallShape(height) : clampWallShape(height + vertical * dy),
    // 无论拖的是左边还是右边，中心都朝拖动方向移动一半；
    // 上下同理。这样只有被拖的那条边在动，对边锁定。
    shiftX: horizontal === 0 ? 0 : dx / 2,
    shiftY: vertical === 0 ? 0 : dy / 2,
  };
}

/** 把手方向随物件旋转后，选最接近的八方向光标。 */
export function wallResizeCursor(handle: WallResizeHandle, rotation = 0): string {
  const base: Record<WallResizeHandle, number> = {
    e: 0,
    se: 45,
    s: 90,
    sw: 135,
    w: 180,
    nw: 225,
    n: 270,
    ne: 315,
  };
  const angle = (((base[handle] + (Number.isFinite(rotation) ? rotation : 0)) % 180) + 180) % 180;
  if (angle < 22.5 || angle >= 157.5) return 'ew-resize';
  if (angle < 67.5) return 'nwse-resize';
  if (angle < 112.5) return 'ns-resize';
  return 'nesw-resize';
}

/**
 * 把一次屏幕拖动换算成拍立得的新位置与宽高。
 * 先把屏幕位移逆旋转成相纸本地坐标：拖边只改那一条边（对边锁死），
 * 拖角同时改宽高；中心位移再旋回屏幕方向。
 * unit 是 1 倍宽高对应的像素（含墙面缩放），wallWidth / wallHeight 也是含缩放的墙面像素。
 */
export function resizeWallPolaroidFromDrag(
  item: { x: number; y: number; width?: number; height?: number; rotation?: number },
  screenDx: number,
  screenDy: number,
  options: { unit: number; wallWidth: number; wallHeight: number; handle: WallResizeHandle },
): { x: number; y: number; width: number; height: number } | null {
  const { unit, wallWidth, wallHeight, handle } = options;
  if (!(unit > 0) || !(wallWidth > 0) || !(wallHeight > 0)) return null;
  const rotation = Number.isFinite(item.rotation) ? (item.rotation as number) : 0;
  const rad = (rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dxScreen = Number.isFinite(screenDx) ? screenDx : 0;
  const dyScreen = Number.isFinite(screenDy) ? screenDy : 0;
  const localX = (dxScreen * cos + dyScreen * sin) / unit;
  const localY = (-dxScreen * sin + dyScreen * cos) / unit;
  const shaped = resizeWallByHandle(item.width ?? 1, item.height ?? 1, localX, localY, handle);
  const shiftPxX = shaped.shiftX * unit;
  const shiftPxY = shaped.shiftY * unit;
  const screenShiftX = shiftPxX * cos - shiftPxY * sin;
  const screenShiftY = shiftPxX * sin + shiftPxY * cos;
  return {
    x: normalizeWallPoint(item.x + screenShiftX / wallWidth),
    y: normalizeWallPoint(item.y + screenShiftY / wallHeight),
    width: shaped.width,
    height: shaped.height,
  };
}

/**
 * 相纸上实际显示的日期：手填优先；没有手填时只在照片带 EXIF 拍摄日期时
 * 自动显示，绝不用导入日期顶替。未勾选“显示日期”时返回 null。
 */
export function wallPolaroidDateText(
  item: { showDate?: boolean; dateText?: string },
  photo: Pick<Photo, 'takenAt' | 'takenAtSource'> | null | undefined,
): string | null {
  if (!item.showDate) return null;
  const manual = normalizeWallPolaroidDate(item.dateText);
  if (manual) return manual;
  if (photo?.takenAtSource === 'exif') return formatWallPolaroidDate(photo.takenAt);
  return null;
}

/** 背景墙视图：缩放倍数与平移像素。 */
export interface WallView {
  zoom: number;
  panX: number;
  panY: number;
}

export function clampWallZoom(value: number, fallback = 1): number {
  const n = Number.isFinite(value) ? value : fallback;
  return Math.round(Math.min(WALL_MAX_ZOOM, Math.max(WALL_MIN_ZOOM, n)) * 1000) / 1000;
}

/** 以光标为锚点缩放墙面：锚点下的墙面位置保持不动。 */
export function zoomWallView(view: WallView, nextZoom: number, focusX: number, focusY: number): WallView {
  const current = clampWallZoom(view.zoom);
  const zoom = clampWallZoom(nextZoom, current);
  const ratio = zoom / current;
  return {
    zoom,
    panX: Math.round((focusX - (focusX - view.panX) * ratio) * 100) / 100,
    panY: Math.round((focusY - (focusY - view.panY) * ratio) * 100) / 100,
  };
}

/**
 * 当前视口中心对应的墙面世界坐标（0～1，可超出范围）。
 * 新贴的便签、拍立得、贴纸、文本框都落在这里：
 * 用户把内容布置到离原点很远的地方后，新贴的东西仍然出现在眼前。
 */
export function wallViewportCenter(
  view: Pick<WallView, 'zoom' | 'panX' | 'panY'>,
  width: number,
  height: number,
): { x: number; y: number } {
  if (!(width > 0) || !(height > 0)) return { x: 0.5, y: 0.5 };
  const zoom = clampWallZoom(view.zoom);
  return {
    x: normalizeWallPoint((width / 2 - view.panX) / (width * zoom)),
    y: normalizeWallPoint((height / 2 - view.panY) / (height * zoom)),
  };
}

/** 拖动背景墙：按指针位移更新平移量，缩放保持不变。 */
export function panWallView(view: WallView, dx: number, dy: number): WallView {
  const moveX = Number.isFinite(dx) ? dx : 0;
  const moveY = Number.isFinite(dy) ? dy : 0;
  return {
    zoom: view.zoom,
    panX: Math.round((view.panX + moveX) * 100) / 100,
    panY: Math.round((view.panY + moveY) * 100) / 100,
  };
}

/**
 * 背景墙纹理层用的 CSS 变量：瓦片大小 × 缩放、纹理原点跟随平移，
 * 与便签层共用同一套视图参数，缩放和拖动时墙纸不会“钉”在原地。
 */
export function wallBackdropVars(view: WallView): {
  '--wall-zoom': number;
  '--wall-pan-x': string;
  '--wall-pan-y': string;
} {
  const zoom = clampWallZoom(view.zoom);
  const round = (value: number) => Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
  return {
    '--wall-zoom': zoom,
    '--wall-pan-x': `${round(view.panX)}px`,
    '--wall-pan-y': `${round(view.panY)}px`,
  };
}

/** 轻微的、可复现的随机倾斜：同样数量的物品得到同样的角度，便于测试与重绘稳定。 */
export function tiltForIndex(index: number): number {
  const table = [-4.5, 3.2, -2.1, 5.4, -5.8, 1.8, 4.1, -3.6, 2.6, -1.2, 5.9, -4.9];
  return table[index % table.length];
}

/** 落点已被占用时沿对角线轻微错开：仍留在视野里，又不会完全叠住看不见。 */
const WALL_PLACEMENT_GAP = 0.02;
const WALL_PLACEMENT_STEP = 0.02;
const WALL_PLACEMENT_TRIES = 12;

/**
 * 新贴内容的落点：默认放在 origin（调用方传入当前视口中心对应的世界坐标）；
 * 这个位置已经有东西时按固定步长错开，避免连续贴多张时完全重叠。
 * 坐标不夹取到 0～1：墙面向四周无限延伸，视口中心可能落在首屏范围之外。
 */
export function nextWallPlacement(
  existing: Pick<WallItem, 'x' | 'y'>[],
  scale = WALL_DEFAULT_SCALE,
  origin: { x: number; y: number } = { x: 0.5, y: 0.5 },
): { x: number; y: number; scale: number; rotation: number } {
  let x = normalizeWallPoint(origin.x);
  let y = normalizeWallPoint(origin.y);
  for (let attempt = 0; attempt < WALL_PLACEMENT_TRIES; attempt += 1) {
    const taken = existing.some(
      (item) =>
        Math.abs(item.x - x) < WALL_PLACEMENT_GAP && Math.abs(item.y - y) < WALL_PLACEMENT_GAP,
    );
    if (!taken) break;
    x = normalizeWallPoint(x + WALL_PLACEMENT_STEP);
    y = normalizeWallPoint(y + WALL_PLACEMENT_STEP);
  }
  return { x, y, scale, rotation: tiltForIndex(existing.length) };
}

export function zTop(items: Pick<WallItem, 'zIndex'>[]): number {
  return items.reduce((max, item) => Math.max(max, item.zIndex), 0);
}

export function zBottom(items: Pick<WallItem, 'zIndex'>[]): number {
  return items.reduce((min, item) => Math.min(min, item.zIndex), 0);
}

/** 把新写的便签放进列表最前，并按 id 去重，保证墙上的便签立刻有内容。 */
export function upsertWallNote(notes: Note[], note: Note): Note[] {
  return [note, ...notes.filter((entry) => entry.id !== note.id)];
}

/** 右侧信息栏改便签正文、字体或提醒时，替换对应随笔并刷新更新时间。 */
export type WallNotePatch = Partial<Pick<Note, 'text' | 'calendarReminder' | 'fontFamily' | 'bold'>>;

export function patchWallNote(
  notes: Note[],
  noteId: string,
  patch: WallNotePatch,
  now = new Date().toISOString(),
): Note[] {
  return notes.map((note) => (note.id === noteId ? { ...note, ...patch, updatedAt: now } : note));
}

/** 便签纸色的可读墨色：深色纸用浅字，浅色纸用深字。 */
export function inkForPaper(paperColor: string): string {
  const hex = paperColor.replace('#', '');
  const int = Number.parseInt(hex, 16);
  if (!Number.isFinite(int)) return '#3a322a';
  const r = (int >> 16) & 255;
  const g = (int >> 8) & 255;
  const b = int & 255;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.55 ? '#f7f2e8' : '#3a322a';
}

export const DEFAULT_WALL_ID = 'wall-main';
export const WALL_NAME_MAX = 24;

export function wallDisplayName(wall: Pick<Wall, 'name'>, index: number): string {
  const name = (wall.name ?? '').trim();
  return name || `墙面 ${index + 1}`;
}

export function nextWallName(walls: Pick<Wall, 'name'>[]): string {
  return `墙面 ${walls.length + 1}`;
}

/** 墙面名称：去掉首尾空白并截断到上限；空名视为未命名，页签回退成「墙面 N」。 */
export function normalizeWallName(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  return value.trim().slice(0, WALL_NAME_MAX) || undefined;
}

/** 新墙面：默认墙纸、空白便签区，进入即可贴东西。 */
export function createWall(wallId: string, name?: string): Wall {
  return {
    wallId,
    name: normalizeWallName(name),
    wallpaper: normalizeWallpaper(undefined),
    items: [],
    backgroundImage: null,
    customPapers: [],
    customWallpapers: [],
  };
}

/** 归一化一面墙：保留便签坐标不做夹取，只修墙纸/图片库等字段。 */
export function normalizeWall(input: Partial<Wall> | null | undefined, index = 0): Wall {
  const source = input ?? {};
  const customPapers = normalizeCustomPapers(source.customPapers);
  const customWallpapers = Array.from(new Set(
    (Array.isArray(source.customWallpapers) ? source.customWallpapers : []).filter(
      (id): id is string => typeof id === 'string' && id.trim() !== '',
    ),
  ));
  const backgroundImage = typeof source.backgroundImage === 'string' && source.backgroundImage.trim() !== ''
    ? source.backgroundImage
    : null;
  if (backgroundImage && !customWallpapers.includes(backgroundImage)) {
    customWallpapers.unshift(backgroundImage);
  }
  return {
    wallId: typeof source.wallId === 'string' && source.wallId.trim() !== '' ? source.wallId : `wall-${index + 1}`,
    name: normalizeWallName(source.name),
    wallpaper: normalizeWallpaper(source.wallpaper),
    items: Array.isArray(source.items) ? source.items : [],
    backgroundImage,
    customPapers,
    customWallpapers,
  };
}

/**
 * 多面墙数据迁移：现有单墙 { wall } 自动变成 walls 的第一面，
 * 一张便签都不丢；currentWallId 失效时回落到第一面墙。
 */
export function normalizeWallState(input: unknown): WallState {
  const source = (input ?? {}) as {
    walls?: unknown;
    currentWallId?: unknown;
    wall?: unknown;
  };
  const rawWalls = Array.isArray(source.walls)
    ? source.walls
    : source.wall && typeof source.wall === 'object'
      ? [source.wall]
      : [];
  const walls = rawWalls.length > 0
    ? rawWalls.map((entry, index) => normalizeWall(entry as Partial<Wall>, index))
    : [createWall(DEFAULT_WALL_ID)];
  const seen = new Set<string>();
  const unique = walls.map((wall, index) => {
    let id = wall.wallId;
    if (seen.has(id)) id = `${id}-${index + 1}`;
    seen.add(id);
    return id === wall.wallId ? wall : { ...wall, wallId: id };
  });
  const requested = typeof source.currentWallId === 'string' ? source.currentWallId : '';
  const currentWallId = unique.some((wall) => wall.wallId === requested) ? requested : unique[0].wallId;
  return { walls: unique, currentWallId };
}

export function activeWall(state: WallState): Wall {
  return state.walls.find((wall) => wall.wallId === state.currentWallId) ?? state.walls[0];
}

