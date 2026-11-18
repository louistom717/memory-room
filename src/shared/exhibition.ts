import type { Exhibition, ExhibitionItem, ExhibitionWall, FrameStyle } from './types.ts';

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
