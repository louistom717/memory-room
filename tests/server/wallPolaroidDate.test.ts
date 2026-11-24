import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WALL_POLAROID_PAD_MAX } from '../../src/shared/wall.ts';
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

  it('文字字号倍率默认 1、放大不设上限，非法值回退 1', async () => {
    const wall = await getWall();
    const res = await saveWall(
      [
        polaroid('cap-size-1', { caption: '大一点', captionSize: 8 }),
        polaroid('cap-size-2', { caption: '不设上限', captionSize: 120 }),
        polaroid('cap-size-3', { caption: '零', captionSize: 0 }),
        polaroid('cap-size-4', { caption: '负数', captionSize: -2 }),
        polaroid('cap-size-5', { caption: '旧数据' }),
      ],
      wall.wall.currentWallId,
    );
    expect(res.statusCode).toBe(200);
    const items = res.json().items as { id: string; captionSize?: number }[];
    expect(items.find((item) => item.id === 'cap-size-1')?.captionSize).toBe(8);
    expect(items.find((item) => item.id === 'cap-size-2')?.captionSize).toBe(120);
    expect(items.find((item) => item.id === 'cap-size-3')?.captionSize).toBe(1);
    expect(items.find((item) => item.id === 'cap-size-4')?.captionSize).toBe(1);
    // 旧数据没有 captionSize，保存后也不应凭空多出字段
    expect(items.find((item) => item.id === 'cap-size-5')?.captionSize).toBeUndefined();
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

  it('显示文字开关、文字位置与旋转、日期旋转都能持久化', async () => {
    const wall = await getWall();
    const res = await saveWall(
      [
        polaroid('caption-1', {
          caption: '夏天的风',
          showCaption: false,
          captionX: 33.5,
          captionY: 61.25,
          captionRotation: 720 + 15,
          showDate: true,
          dateText: '2026.11.22',
          dateRotation: -90,
        }),
        polaroid('caption-2', { caption: '默认位置' }),
      ],
      wall.wall.currentWallId,
    );
    expect(res.statusCode).toBe(200);
    const items = res.json().items as {
      id: string;
      showCaption?: boolean;
      captionX?: number;
      captionY?: number;
      captionRotation?: number;
      dateRotation?: number;
    }[];
    const hidden = items.find((item) => item.id === 'caption-1');
    expect(hidden?.showCaption).toBe(false);
    expect(hidden?.captionX).toBe(33.5);
    expect(hidden?.captionY).toBe(61.25);
    // 旋转角归一化到 (-180, 180]：735° 记为 15°
    expect(hidden?.captionRotation).toBe(15);
    expect(hidden?.dateRotation).toBe(-90);

    // 旧拍立得没有这些字段时不会凭空多写
    const legacy = items.find((item) => item.id === 'caption-2');
    expect(legacy?.showCaption).toBeUndefined();
    expect(legacy?.captionX).toBeUndefined();
    expect(legacy?.dateRotation).toBeUndefined();

    const reread = await getWall();
    const kept = reread.wall.items.find((entry: { id: string }) => entry.id === 'caption-1');
    expect(kept).toMatchObject({
      caption: '夏天的风',
      showCaption: false,
      captionX: 33.5,
      captionY: 61.25,
      captionRotation: 15,
      dateRotation: -90,
    });
  });

  it('相纸质感随墙面保存，未知值回退哑光，旧数据不多写', async () => {
    const wall = await getWall();
    const res = await saveWall(
      [
        polaroid('tex-1', { paperTexture: 'velvet' }),
        polaroid('tex-2', { paperTexture: 'satin' }),
        polaroid('tex-3', { paperTexture: 'glossy' }),
        polaroid('tex-4'),
      ],
      wall.wall.currentWallId,
    );
    expect(res.statusCode).toBe(200);
    const items = res.json().items as { id: string; paperTexture?: string }[];
    expect(items.find((item) => item.id === 'tex-1')?.paperTexture).toBe('velvet');
    expect(items.find((item) => item.id === 'tex-2')?.paperTexture).toBe('satin');
    // 不认识的质感回退哑光
    expect(items.find((item) => item.id === 'tex-3')?.paperTexture).toBe('matte');
    // 旧拍立得没有质感字段时不会凭空多写
    expect(items.find((item) => item.id === 'tex-4')?.paperTexture).toBeUndefined();

    const reread = await getWall();
    const kept = reread.wall.items.find((entry: { id: string }) => entry.id === 'tex-1');
    expect(kept?.paperTexture).toBe('velvet');
  });

  it('文字位置越界会夹到 0～100', async () => {
    const wall = await getWall();
    const res = await saveWall(
      [polaroid('caption-clamp', { caption: '边上', captionX: -20, captionY: 150 })],
      wall.wall.currentWallId,
    );
    expect(res.statusCode).toBe(200);
    const item = res.json().items[0];
    expect(item.captionX).toBe(0);
    expect(item.captionY).toBe(100);
  });

  it('照片四边留白分别保存，负数归零、超大夹住，旧数据不多写字段', async () => {
    const wall = await getWall();
    const res = await saveWall(
      [
        polaroid('pad-1', {
          photoPadTop: 0,
          photoPadRight: 12.5,
          photoPadBottom: 40,
          photoPadLeft: 3,
        }),
        polaroid('pad-2', { photoPadTop: -5, photoPadBottom: 999 }),
        polaroid('pad-3'),
      ],
      wall.wall.currentWallId,
    );
    expect(res.statusCode).toBe(200);
    const items = res.json().items as {
      id: string;
      photoPadTop?: number;
      photoPadRight?: number;
      photoPadBottom?: number;
      photoPadLeft?: number;
    }[];
    const custom = items.find((item) => item.id === 'pad-1');
    expect(custom?.photoPadTop).toBe(0);
    expect(custom?.photoPadRight).toBe(12.5);
    expect(custom?.photoPadBottom).toBe(40);
    expect(custom?.photoPadLeft).toBe(3);

    const clamped = items.find((item) => item.id === 'pad-2');
    expect(clamped?.photoPadTop).toBe(0);
    expect(clamped?.photoPadBottom).toBe(WALL_POLAROID_PAD_MAX);

    // 旧拍立得没有留白字段时，保存后也不会凭空多写
    const legacy = items.find((item) => item.id === 'pad-3');
    expect(legacy?.photoPadTop).toBeUndefined();
    expect(legacy?.photoPadRight).toBeUndefined();

    const reread = await getWall();
    const kept = reread.wall.items.find((entry: { id: string }) => entry.id === 'pad-1');
    expect(kept).toMatchObject({
      photoPadTop: 0,
      photoPadRight: 12.5,
      photoPadBottom: 40,
      photoPadLeft: 3,
    });
  });

  it('日期颜色随墙面保存，旧数据不多写，非法颜色整批拒绝', async () => {
    const wall = await getWall();
    const wallId = wall.wall.currentWallId;
    const res = await saveWall(
      [
        polaroid('date-color-1', {
          showDate: true,
          dateText: '2026.11.22',
          dateColor: '#3366AA',
        }),
        polaroid('date-color-2', { showDate: true, dateText: '2026.11.22' }),
      ],
      wallId,
    );
    expect(res.statusCode).toBe(200);
    const items = res.json().items as { id: string; dateColor?: string }[];
    expect(items.find((item) => item.id === 'date-color-1')?.dateColor).toBe('#3366aa');
    // 没选色的旧拍立得不会凭空多写字段
    expect(items.find((item) => item.id === 'date-color-2')?.dateColor).toBeUndefined();

    const reread = await getWall();
    const kept = reread.wall.items.find((entry: { id: string }) => entry.id === 'date-color-1');
    expect(kept?.dateColor).toBe('#3366aa');

    const bad = await saveWall(
      [polaroid('date-color-1', { showDate: true, dateColor: 'navy' })],
      wallId,
    );
    expect(bad.statusCode).toBe(400);
    const after = await getWall();
    const unchanged = after.wall.items.find((entry: { id: string }) => entry.id === 'date-color-1');
    expect(unchanged?.dateColor).toBe('#3366aa');
  });

  it('日期渐变随墙面保存，非法方向或颜色整批拒绝且不落盘', async () => {
    const wall = await getWall();
    const wallId = wall.wall.currentWallId;
    const res = await saveWall(
      [
        polaroid('date-gradient-1', {
          showDate: true,
          dateText: '2026.11.22',
          dateColorGradient: { from: '#112233', to: '#AABBCC', direction: 'to-bottom' },
        }),
        polaroid('date-gradient-2', { showDate: true, dateText: '2026.11.22' }),
      ],
      wallId,
    );
    expect(res.statusCode).toBe(200);
    const items = res.json().items as {
      id: string;
      dateColorGradient?: { from: string; to: string; direction: string };
    }[];
    expect(items.find((item) => item.id === 'date-gradient-1')?.dateColorGradient).toEqual({
      from: '#112233',
      to: '#aabbcc',
      direction: 'to-bottom',
    });
    // 未设置渐变的日期不写多余字段
    expect(items.find((item) => item.id === 'date-gradient-2')?.dateColorGradient).toBeUndefined();

    const reread = await getWall();
    expect(
      reread.wall.items.find((entry: { id: string }) => entry.id === 'date-gradient-1')
        ?.dateColorGradient,
    ).toEqual({ from: '#112233', to: '#aabbcc', direction: 'to-bottom' });

    // 方向不在列表内：schema 拒绝，整批 400
    const badDirection = await saveWall(
      [
        polaroid('date-gradient-1', {
          dateColorGradient: { from: '#112233', to: '#aabbcc', direction: 'diagonal' },
        }),
      ],
      wallId,
    );
    expect(badDirection.statusCode).toBe(400);

    // 渐变颜色不是 #rrggbb：整批 400
    const badColor = await saveWall(
      [
        polaroid('date-gradient-1', {
          dateColorGradient: { from: '#112233', to: 'red', direction: 'to-left' },
        }),
      ],
      wallId,
    );
    expect(badColor.statusCode).toBe(400);

    const after = await getWall();
    const unchanged = after.wall.items.find(
      (entry: { id: string }) => entry.id === 'date-gradient-1',
    );
    expect(unchanged?.dateColorGradient).toEqual({
      from: '#112233',
      to: '#aabbcc',
      direction: 'to-bottom',
    });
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
