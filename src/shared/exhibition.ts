import type { Exhibition, ExhibitionItem, ExhibitionWall, FrameStyle } from './types.ts';
import { normalizeExhibitionSpace, normalizeSpaceTextures } from './exhibitionSpace.ts';

/** 一间展厅最多几面墙；展厅总数不宜无限增长。 */
export const HALL_MAX_WALLS = 12;
export const HALL_MAX_COUNT = 20;

/** 三种相框（PRD 5.3：细木框 / 黑框 / 无框） */
export const FRAME_PRESETS: Record<FrameStyle, { label: string; hint: string }> = {
  wood: { label: '细木框', hint: '暖木色窄边，衬暖调照片' },
  black: { label: '黑框', hint: '黑窄边，白墙上最利落' },
  none: { label: '无框', hint: '只剩一道投影，像直接贴在墙上' },
};

export const FRAME_STYLES: FrameStyle[] = ['wood', 'black', 'none'];

export const ITEM_MIN_SCALE = 0.06;
export const ITEM_MAX_SCALE = 0.6;
export const ITEM_MAX_COUNT = 40;
export const DEFAULT_SCALE = 0.22;
/** 墙面固定 16:9，作品按照片比例换算成宽高，避免竖图被墙裁掉下半截。 */
export const WALL_ASPECT = 16 / 9;
export const WALL_MAX_HEIGHT = 0.86;
export const ITEM_MIN_SIZE = 0.04;

export function normalizeFrame(value: unknown): FrameStyle {
  return value === 'wood' || value === 'black' || value === 'none' ? value : 'black';
}

/** 墙面坐标是相对值：0 左/上，1 右/下；保留 4 位小数避免浮点噪声写进数据文件。 */
export function clampCoordinate(value: number, fallback = 0.5): number {
  const n = Number.isFinite(value) ? value : fallback;
  return Math.round(Math.min(1, Math.max(0, n)) * 10000) / 10000;
}

export function clampScale(value: number, fallback = DEFAULT_SCALE): number {
  const n = Number.isFinite(value) ? value : fallback;
  return Math.round(Math.min(ITEM_MAX_SCALE, Math.max(ITEM_MIN_SCALE, n)) * 1000) / 1000;
}

export interface WallRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** 按照片比例把作品宽度换算成墙面上的高宽（均相对墙面）。 */
export function displayBox(scale: number, aspect: number): { width: number; height: number } {
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 4 / 3;
  const height = scale / safeAspect / WALL_ASPECT;
  if (height <= WALL_MAX_HEIGHT) return { width: scale, height };
  return { width: scale * (WALL_MAX_HEIGHT / height), height: WALL_MAX_HEIGHT };
}

/** 作品在墙面上的实际框：用户拖过边框就按存下来的宽高，否则根据 scale 与照片比例换算。 */
export function itemDisplayBox(
  item: Pick<ExhibitionItem, 'scale' | 'w' | 'h'>,
  aspect: number,
): { width: number; height: number } {
  if (typeof item.w === 'number' && typeof item.h === 'number' && item.w > 0 && item.h > 0) {
    return { width: Math.min(1, item.w), height: Math.min(1, item.h) };
  }
  return displayBox(item.scale, aspect);
}

export interface ItemBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type ResizeDir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

/** 键盘切换墙面时把目标下标夹在有效范围内。 */
export function stepWallIndex(current: number, delta: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(total - 1, Math.max(0, current + delta));
}

const round4 = (value: number) => Math.round(value * 10000) / 10000;

/**
 * 拖拽相框某条边/角改变宽高：北/西边移动时左上角跟着走，南/东边只改尺寸。
 * 宽高不小于 min，也不越出墙面。
 */
export function resizeItemBox(box: ItemBox, dir: ResizeDir, dx: number, dy: number, min = ITEM_MIN_SIZE): ItemBox {
  let { x, y, w, h } = box;
  if (dir.includes('e')) w = Math.min(Math.max(box.w + dx, min), 1 - box.x);
  if (dir.includes('s')) h = Math.min(Math.max(box.h + dy, min), 1 - box.y);
  if (dir.includes('w')) {
    w = Math.min(Math.max(box.w - dx, min), box.x + box.w);
    x = box.x + box.w - w;
  }
  if (dir.includes('n')) {
    h = Math.min(Math.max(box.h - dy, min), box.y + box.h);
    y = box.y + box.h - h;
  }
  return { x: round4(x), y: round4(y), w: round4(w), h: round4(h) };
}

/** 展签默认摆在画框正下方居中；拖动过后使用存下来的位置。 */
export function labelPoint(
  item: Pick<ExhibitionItem, 'x' | 'y' | 'scale' | 'w' | 'h' | 'labelX' | 'labelY'>,
  aspect: number,
): { x: number; y: number } {
  const box = itemDisplayBox(item, aspect);
  return {
    x: typeof item.labelX === 'number' ? item.labelX : clampCoordinate(item.x),
    y: typeof item.labelY === 'number' ? item.labelY : clampCoordinate(item.y + box.height / 2 + 0.015),
  };
}

/** 指针位置换算成墙面相对坐标（用于拖入照片与拖动作品）。 */
export function wallPointFromClient(
  clientX: number,
  clientY: number,
  rect: WallRect,
): { x: number; y: number } {
  if (rect.width <= 0 || rect.height <= 0) return { x: 0.5, y: 0.5 };
  return {
    x: clampCoordinate((clientX - rect.left) / rect.width),
    y: clampCoordinate((clientY - rect.top) / rect.height),
  };
}

const SLOT_X = [0.2, 0.4, 0.6, 0.8];
const SLOT_Y = [0.26, 0.5, 0.74];

/**
 * 新作品默认摆放：4×3 的格子里挑一个还空着的位置，
 * 放满后从左上角开始按索引轻微错位，避免完全重叠。
 */
export function nextPlacement(
  existing: Pick<ExhibitionItem, 'x' | 'y'>[],
  scale = DEFAULT_SCALE,
): { x: number; y: number; scale: number } {
  for (const y of SLOT_Y) {
    for (const x of SLOT_X) {
      const taken = existing.some((item) => Math.abs(item.x - x) < 0.04 && Math.abs(item.y - y) < 0.04);
      if (!taken) return { x, y, scale };
    }
  }
  const index = existing.length % 12;
  return {
    x: clampCoordinate(SLOT_X[index % 4] + 0.02),
    y: clampCoordinate(SLOT_Y[Math.floor(index / 4)] + 0.02),
    scale,
  };
}

/** 按 z 升序渲染（z 大的压在上面）。 */
export function sortForDisplay(items: ExhibitionItem[]): ExhibitionItem[] {
  return [...items].sort((a, b) => a.z - b.z || a.id.localeCompare(b.id));
}

export function topZ(items: ExhibitionItem[]): number {
  return items.reduce((max, item) => Math.max(max, item.z), 0);
}

export interface ClickTargetLike {
  closest(selector: string): unknown;
}

/**
 * 墙面点击是否落在作品上。
 * 落在作品上要保持/切换为选中，只有点空白墙面才取消选择。
 */
export function clickedInsideWork(target: ClickTargetLike | null | undefined): boolean {
  return Boolean(target?.closest('.ex-work'));
}

/** 旧版数据只有一个 items 数组，读取时补成一面墙，避免丢作品。 */
export function normalizeExhibition(
  input: Pick<Exhibition, 'id' | 'name' | 'wallPaper' | 'updatedAt'> & {
    walls?: ExhibitionWall[];
    items?: ExhibitionItem[];
    space?: unknown;
    textures?: unknown;
  },
): Exhibition {
  const walls =
    Array.isArray(input.walls) && input.walls.length > 0
      ? input.walls.map((wall, index) => ({
          id: wall.id || `${input.id}-wall-${index + 1}`,
          name: wall.name || `墙面 ${index + 1}`,
          items: Array.isArray(wall.items) ? wall.items : [],
        }))
      : [
          {
            id: `${input.id}-wall-1`,
            name: '墙面 1',
            items: Array.isArray(input.items) ? input.items : [],
          },
        ];
  return {
    id: input.id,
    name: input.name,
    wallPaper: input.wallPaper,
    updatedAt: input.updatedAt,
    space: normalizeExhibitionSpace(input.space),
    textures: normalizeSpaceTextures(input.textures),
    walls,
  };
}

export function itemCountOfHall(hall: Pick<Exhibition, 'walls'>): number {
  return hall.walls.reduce((total, wall) => total + wall.items.length, 0);
}

/** 展厅入口卡片用第一件有照片的作品当封面。 */
export function coverItemOfHall(hall: Pick<Exhibition, 'walls'>): ExhibitionItem | undefined {
  for (const wall of hall.walls) {
    if (wall.items.length > 0) return wall.items[0];
  }
  return undefined;
}
