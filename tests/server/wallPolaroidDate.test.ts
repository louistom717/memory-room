import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupDir, importOne, startServer, tempDir, type TestServer } from './helpers.ts';

let photoId = '';

function polaroid(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    type: 'polaroid',
    photoId,
    caption: '',
    x: 0.5,
    y: 0.5,
    scale: 1,
    rotation: 0,
    zIndex: 1,
    ...overrides,
  };
}

describe('随心贴：拍立得日期持久化', () => {
  let server: TestServer;
  let dir: string;

  const getWall = async () => (await server.app.inject({ method: 'GET', url: '/api/wall' })).json();

  const saveWall = async (items: unknown[], wallId?: string) =>
    server.app.inject({
      method: 'PUT',
      url: '/api/wall',
      payload: { wallId, items },
    });

  beforeAll(async () => {
    dir = await tempDir('memory-wall-polaroid-date-');
    server = await startServer(dir);
    photoId = (await importOne(server.app, 'date-photo.jpg', '#3a6f8a')).id;
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dir);
  });

  it('显示开关、手填日期、字体、字号与位置保存后仍在', async () => {
    const wall = await getWall();
    const res = await saveWall(
      [
        polaroid('date-1', {
          showDate: true,
          dateText: '2026-11-22',
          dateFont: 'date-marker',
          dateSize: 2.5,
          dateX: 42.5,
          dateY: 28.25,
        }),
      ],
      wall.wall.currentWallId,
    );
    expect(res.statusCode).toBe(200);
    const saved = res.json().items[0];
    expect(saved.showDate).toBe(true);
    expect(saved.dateText).toBe('2026.11.22');
    expect(saved.dateFont).toBe('date-marker');
    expect(saved.dateSize).toBe(2.5);
    expect(saved.dateX).toBe(42.5);
    expect(saved.dateY).toBe(28.25);

    const reread = await getWall();
    const item = reread.wall.items.find((entry: { id: string }) => entry.id === 'date-1');
    expect(item).toMatchObject({
      showDate: true,
      dateText: '2026.11.22',
      dateFont: 'date-marker',
      dateSize: 2.5,
      dateX: 42.5,
      dateY: 28.25,
    });
  });

  it('日期字号默认 1、放大不设上限，0 与负数回退默认且不写坏旧数据', async () => {
    const wall = await getWall();
    const res = await saveWall(
      [
        polaroid('size-1', { showDate: true, dateSize: 8 }),
        polaroid('size-2', { showDate: true, dateSize: 120 }),
        polaroid('size-3', { showDate: true, dateSize: 0 }),
        polaroid('size-4', { showDate: true, dateSize: -2 }),
        // 旧数据没有 dateSize，保存后也不应凭空多出字段
        polaroid('size-5', { showDate: true }),
      ],
      wall.wall.currentWallId,
    );
    expect(res.statusCode).toBe(200);
    const items = res.json().items as { id: string; dateSize?: number }[];
    expect(items.find((item) => item.id === 'size-1')?.dateSize).toBe(8);
    expect(items.find((item) => item.id === 'size-2')?.dateSize).toBe(120);
    expect(items.find((item) => item.id === 'size-3')?.dateSize).toBe(1);
    expect(items.find((item) => item.id === 'size-4')?.dateSize).toBe(1);
    expect(items.find((item) => item.id === 'size-5')?.dateSize).toBeUndefined();
  });

  it('日期位置越界会夹到 0～100，未勾选时不写入日期字段', async () => {
    const wall = await getWall();
    const res = await saveWall(
      [
        polaroid('date-2', { showDate: true, dateX: -12, dateY: 140 }),
        polaroid('date-3', { showDate: false, dateText: '2026.01.02', dateX: 30 }),
      ],
      wall.wall.currentWallId,
    );
    expect(res.statusCode).toBe(200);
    const [shown, hidden] = res.json().items;
    expect(shown.dateX).toBe(0);
    expect(shown.dateY).toBe(100);
    expect(hidden.showDate).toBeUndefined();
    // 不勾选时只隐藏，手填内容留着，重新勾选不用重填
    expect(hidden.dateText).toBe('2026.01.02');
    expect(hidden.dateX).toBeUndefined();
  });

  it('非法日期整批拒绝，现有墙保持原样', async () => {
    const before = await getWall();
    const wallId = before.wall.currentWallId;
    const ok = await saveWall([polaroid('keep-1')], wallId);
    expect(ok.statusCode).toBe(200);

    const bad = await saveWall(
      [polaroid('keep-1', { showDate: true }), polaroid('bad-1', { showDate: true, dateText: '2026.13.40' })],
      wallId,
    );
    expect(bad.statusCode).toBe(400);

    const after = await getWall();
    expect(after.wall.items).toHaveLength(1);
    expect(after.wall.items[0].id).toBe('keep-1');
    expect(after.wall.items[0].showDate).toBeUndefined();
  });
});
