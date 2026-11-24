import { describe, expect, it } from 'vitest';
import {
  createWall,
  normalizeWall,
  normalizeWallName,
  normalizeWallState,
  WALL_NAME_MAX,
  wallDisplayName,
} from '../../src/shared/wall.ts';
import type { WallItem } from '../../src/shared/types.ts';

function noteItem(id: string, x: number, y: number): WallItem {
  return {
    id,
    type: 'note',
    noteId: `note-${id}`,
    paperColor: '#f3e7c9',
    paperImage: null,
    x,
    y,
    scale: 1.2,
    rotation: -3,
    zIndex: 4,
    shape: 'square',
  } as WallItem;
}

describe('随心贴多面墙数据', () => {
  it('旧的单墙数据自动迁移成第一面墙，便签与坐标一张不丢', () => {
    const legacy = {
      wall: {
        wallId: 'main',
        wallpaper: 'linen',
        items: [noteItem('a', 0.2, 0.3), noteItem('b', 1.8, -0.6)],
        backgroundImage: 'photo-bg',
        customPapers: ['paper-1'],
      },
    };
    const state = normalizeWallState(legacy);
    expect(state.walls).toHaveLength(1);
    expect(state.currentWallId).toBe('main');
    expect(state.walls[0].wallpaper).toBe('linen');
    expect(state.walls[0].items).toHaveLength(2);
    expect(state.walls[0].items[0].x).toBe(0.2);
    expect(state.walls[0].items[1].x).toBe(1.8);
    expect(state.walls[0].items[1].y).toBe(-0.6);
    expect(state.walls[0].customPapers).toEqual(['paper-1']);
    // 旧的自定义背景板并入新墙纸库，不丢图
    expect(state.walls[0].backgroundImage).toBe('photo-bg');
    expect(state.walls[0].customWallpapers).toEqual(['photo-bg']);
  });

  it('多面墙各自保留墙纸、便签与自定义墙纸', () => {
    const state = normalizeWallState({
      walls: [
        { wallId: 'w1', name: '旅行', wallpaper: 'cork', items: [noteItem('a', 0.1, 0.1)] },
        { wallId: 'w2', wallpaper: 'linen', items: [noteItem('b', 0.9, 0.2)], customWallpapers: ['p1'] },
      ],
      currentWallId: 'w2',
    });
    expect(state.walls).toHaveLength(2);
    expect(state.currentWallId).toBe('w2');
    expect(state.walls[0].items[0].id).toBe('a');
    expect(state.walls[1].items[0].id).toBe('b');
    expect(state.walls[1].customWallpapers).toEqual(['p1']);
  });

  it('当前墙 id 失效时回落到第一面墙，未知字段不吞数据', () => {
    const state = normalizeWallState({
      walls: [{ wallId: 'w1', wallpaper: 'cork', items: [] }],
      currentWallId: 'ghost',
    });
    expect(state.currentWallId).toBe('w1');
    expect(normalizeWallState(undefined).walls).toHaveLength(1);
  });

  it('新墙面是空白墙，默认墙纸与独立图片库', () => {
    const wall = createWall('fresh', '工作台');
    expect(wall.items).toEqual([]);
    expect(wall.wallpaper).toBe('cork');
    expect(wall.customWallpapers).toEqual([]);
    expect(wall.backgroundImage ?? null).toBeNull();
    expect(wallDisplayName(wall, 0)).toBe('工作台');
    expect(wallDisplayName({}, 2)).toBe('墙面 3');
  });

  it('墙面名称去掉首尾空白、超长截断，空名视为未命名', () => {
    expect(normalizeWallName('  旅行收集  ')).toBe('旅行收集');
    expect(normalizeWallName('')).toBeUndefined();
    expect(normalizeWallName('   ')).toBeUndefined();
    expect(normalizeWallName(null)).toBeUndefined();
    expect(normalizeWallName(42)).toBeUndefined();
    expect(normalizeWallName('墙'.repeat(WALL_NAME_MAX + 6))).toBe('墙'.repeat(WALL_NAME_MAX));
  });

  it('新建与归一化墙面都保留合法名称，损坏名称回退默认', () => {
    expect(createWall('named', '书房').name).toBe('书房');
    expect(createWall('blank', '  ').name).toBeUndefined();
    expect(normalizeWall({ wallId: 'w1', name: ' 日记 ' }).name).toBe('日记');
    expect(normalizeWall({ wallId: 'w2', name: 123 as unknown as string }).name).toBeUndefined();
    expect(wallDisplayName({ name: '日记' }, 0)).toBe('日记');
    expect(wallDisplayName({ name: '  ' }, 1)).toBe('墙面 2');
  });

  it('归一化不夹取便签坐标，也不改动便签内容', () => {
    const items = [
      { ...noteItem('far', 9.5, -4.2), scale: 99, rotation: 180 },
    ] as WallItem[];
    const wall = normalizeWall({ wallId: 'w', wallpaper: 'cork', items });
    expect(wall.items[0].x).toBe(9.5);
    expect(wall.items[0].y).toBe(-4.2);
    expect(wall.items[0].scale).toBe(99);
    expect(wall.items[0].rotation).toBe(180);
  });
});
