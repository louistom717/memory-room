import { describe, expect, it } from 'vitest';
import {
  clampCoordinate,
  clampScale,
  clickedInsideWork,
  coverItemOfHall,
  DEFAULT_SCALE,
  FRAME_STYLES,
  ITEM_MAX_SCALE,
  ITEM_MIN_SCALE,
  itemCountOfHall,
  itemDisplayBox,
  labelPoint,
  nextPlacement,
  normalizeExhibition,
  normalizeFrame,
  resizeItemBox,
  sortForDisplay,
  stepWallIndex,
  topZ,
  wallPointFromClient,
} from '../../src/shared/exhibition.ts';
import type { ExhibitionItem } from '../../src/shared/types.ts';

function item(partial: Partial<ExhibitionItem> & { id: string }): ExhibitionItem {
  return {
    photoId: 'p',
    frame: 'black',
    x: 0.5,
    y: 0.5,
    scale: DEFAULT_SCALE,
    label: '',
    z: 1,
    ...partial,
  };
}

describe('展厅墙面数学与相框', () => {
  it('只接受三种相框，未知值退回黑框', () => {
    expect(FRAME_STYLES).toEqual(['wood', 'black', 'none']);
    expect(normalizeFrame('wood')).toBe('wood');
    expect(normalizeFrame('black')).toBe('black');
    expect(normalizeFrame('none')).toBe('none');
    expect(normalizeFrame('gold')).toBe('black');
    expect(normalizeFrame(undefined)).toBe('black');
  });

  it('坐标被夹在 0～1，尺寸被夹在 6%～60%', () => {
    expect(clampCoordinate(-2)).toBe(0);
    expect(clampCoordinate(3)).toBe(1);
    expect(clampCoordinate(Number.NaN, 0.42)).toBe(0.42);
    expect(clampCoordinate(0.333333333)).toBe(0.3333);

    expect(clampScale(0.001)).toBe(ITEM_MIN_SCALE);
    expect(clampScale(9)).toBe(ITEM_MAX_SCALE);
    expect(clampScale(Number.NaN)).toBe(DEFAULT_SCALE);
    expect(clampScale(0.23567)).toBe(0.236);
  });

  it('指针位置换算成墙面比例，点击墙外也不会越界', () => {
    const rect = { left: 100, top: 50, width: 800, height: 450 };
    expect(wallPointFromClient(500, 275, rect)).toEqual({ x: 0.5, y: 0.5 });
    expect(wallPointFromClient(100, 50, rect)).toEqual({ x: 0, y: 0 });
    expect(wallPointFromClient(900, 500, rect)).toEqual({ x: 1, y: 1 });
    expect(wallPointFromClient(0, 0, rect)).toEqual({ x: 0, y: 0 });
    // 尺寸异常的容器不该产生 NaN 坐标
    expect(wallPointFromClient(10, 10, { left: 0, top: 0, width: 0, height: 0 })).toEqual({ x: 0.5, y: 0.5 });
  });

  it('新作品默认摆在空格子里，不会和已有作品完全重叠', () => {
    const first = nextPlacement([]);
    expect(first.scale).toBe(DEFAULT_SCALE);
    expect(first.x).toBeGreaterThan(0);
    expect(first.x).toBeLessThan(1);
    expect(first.y).toBeGreaterThan(0);
    expect(first.y).toBeLessThan(1);

    const placed: { x: number; y: number }[] = [first];
    for (let i = 0; i < 11; i += 1) {
      const spot = nextPlacement(placed);
      expect(placed.some((p) => Math.abs(p.x - spot.x) < 0.04 && Math.abs(p.y - spot.y) < 0.04)).toBe(false);
      placed.push(spot);
    }
    // 12 个默认格子用完后仍然给出合法坐标
    const overflow = nextPlacement(placed);
    expect(overflow.x).toBeGreaterThanOrEqual(0);
    expect(overflow.x).toBeLessThanOrEqual(1);
    expect(overflow.y).toBeGreaterThanOrEqual(0);
    expect(overflow.y).toBeLessThanOrEqual(1);
  });

  it('渲染顺序按 z 从小到大，层级取最大值', () => {
    const list = [item({ id: 'b', z: 3 }), item({ id: 'a', z: 1 }), item({ id: 'c', z: 2 })];
    expect(sortForDisplay(list).map((entry) => entry.id)).toEqual(['a', 'c', 'b']);
    expect(topZ(list)).toBe(3);
    expect(topZ([])).toBe(0);
  });

  it('点击作品内部不取消选中，点击空白墙面才取消', () => {
    const insideWork = {
      closest: (selector: string) => (selector === '.ex-work' ? { tagName: 'FIGURE' } : null),
    };
    const emptyWall = { closest: () => null };
    expect(clickedInsideWork(insideWork)).toBe(true);
    expect(clickedInsideWork(emptyWall)).toBe(false);
    expect(clickedInsideWork(null)).toBe(false);
  });
});

describe('多展厅数据', () => {
  it('旧版只有 items 的展厅会迁移成一面墙，作品不丢', () => {
    const hall = normalizeExhibition({
      id: 'main',
      name: '一号展厅',
      wallPaper: 'white',
      updatedAt: '2025-01-01T00:00:00.000Z',
      items: [item({ id: 'old-1', photoId: 'p1' }), item({ id: 'old-2', photoId: 'p2' })],
    });
    expect(hall.walls).toHaveLength(1);
    expect(hall.walls[0].items.map((entry) => entry.id)).toEqual(['old-1', 'old-2']);
    expect(itemCountOfHall(hall)).toBe(2);
    expect(coverItemOfHall(hall)?.id).toBe('old-1');
  });

  it('已有的多面墙原样保留，统计覆盖全部墙面', () => {
    const hall = normalizeExhibition({
      id: 'hall-2',
      name: '二楼',
      wallPaper: 'white',
      updatedAt: '2025-01-01T00:00:00.000Z',
      walls: [
        { id: 'w1', name: '东墙', items: [item({ id: 'a' })] },
        { id: 'w2', name: '西墙', items: [item({ id: 'b' }), item({ id: 'c' })] },
      ],
    });
    expect(hall.walls).toHaveLength(2);
    expect(hall.walls[1].name).toBe('西墙');
    expect(itemCountOfHall(hall)).toBe(3);
    expect(coverItemOfHall(hall)?.id).toBe('a');
  });

  it('空展厅返回 undefined 封面，作品数为 0', () => {
    const hall = normalizeExhibition({
      id: 'empty',
      name: '空房',
      wallPaper: 'white',
      updatedAt: '2025-01-01T00:00:00.000Z',
    });
    expect(hall.walls).toHaveLength(1);
    expect(hall.walls[0].items).toEqual([]);
    expect(itemCountOfHall(hall)).toBe(0);
    expect(coverItemOfHall(hall)).toBeUndefined();
  });
});

describe('布展：拖拽相框边框调整形状', () => {
  it('没有自定义宽高时按照片比例换算，有自定义宽高时直接采用', () => {
    const plain = item({ id: 'a', scale: 0.3 });
    expect(itemDisplayBox(plain, 4 / 3).width).toBeCloseTo(0.3, 6);
    const shaped = item({ id: 'b', scale: 0.3, w: 0.42, h: 0.18 });
    expect(itemDisplayBox(shaped, 4 / 3)).toEqual({ width: 0.42, height: 0.18 });
  });

  it('拖右边只改宽，拖下边只改高，相框可以变成任意形状', () => {
    const box = { x: 0.2, y: 0.2, w: 0.3, h: 0.2 };
    const wider = resizeItemBox(box, 'e', 0.1, 0.1);
    expect(wider).toEqual({ x: 0.2, y: 0.2, w: 0.4, h: 0.2 });
    const taller = resizeItemBox(box, 's', 0.1, 0.12);
    expect(taller.w).toBeCloseTo(0.3, 6);
    expect(taller.h).toBeCloseTo(0.32, 6);
  });

  it('拖左边/上边时左上角跟着移动，右下角保持不动', () => {
    const box = { x: 0.2, y: 0.2, w: 0.4, h: 0.4 };
    const left = resizeItemBox(box, 'w', -0.1, 0);
    expect(left.x).toBeCloseTo(0.1, 6);
    expect(left.w).toBeCloseTo(0.5, 6);
    expect(left.x + left.w).toBeCloseTo(0.6, 6);
    const top = resizeItemBox(box, 'n', 0, -0.1);
    expect(top.y).toBeCloseTo(0.1, 6);
    expect(top.h).toBeCloseTo(0.5, 6);
    expect(top.y + top.h).toBeCloseTo(0.6, 6);
  });

  it('展签默认在画框正下方居中，拖动后使用保存的位置', () => {
    const plain = item({ id: 'a', x: 0.4, y: 0.3, scale: 0.3 });
    const box = itemDisplayBox(plain, 4 / 3);
    const defaultPoint = labelPoint(plain, 4 / 3);
    expect(defaultPoint.x).toBeCloseTo(0.4, 6);
    // 展签坐标按墙面坐标保留 4 位小数
    expect(defaultPoint.y).toBeCloseTo(0.3 + box.height / 2 + 0.015, 3);

    const moved = labelPoint({ ...plain, labelX: 0.72, labelY: 0.61 }, 4 / 3);
    expect(moved).toEqual({ x: 0.72, y: 0.61 });
  });

  it('键盘切换墙面时下标不会越界', () => {
    expect(stepWallIndex(0, 1, 3)).toBe(1);
    expect(stepWallIndex(2, 1, 3)).toBe(2);
    expect(stepWallIndex(0, -1, 3)).toBe(0);
    expect(stepWallIndex(1, -1, 3)).toBe(0);
    expect(stepWallIndex(0, 1, 1)).toBe(0);
    expect(stepWallIndex(0, 1, 0)).toBe(0);
  });

  it('角点同时改宽高，且不会拖出墙面或缩到不可见', () => {
    const box = { x: 0.5, y: 0.5, w: 0.3, h: 0.3 };
    const corner = resizeItemBox(box, 'se', 0.5, 0.5);
    expect(corner.w).toBeCloseTo(0.5, 6);
    expect(corner.h).toBeCloseTo(0.5, 6);
    const tiny = resizeItemBox(box, 'se', -5, -5, 0.04);
    expect(tiny.w).toBeCloseTo(0.04, 6);
    expect(tiny.h).toBeCloseTo(0.04, 6);
    const edge = resizeItemBox({ x: 0.8, y: 0.8, w: 0.1, h: 0.1 }, 'nw', 5, 5);
    expect(edge.x).toBeGreaterThanOrEqual(0);
    expect(edge.y).toBeGreaterThanOrEqual(0);
  });
});
