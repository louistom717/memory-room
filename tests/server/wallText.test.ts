import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupDir, startServer, tempDir, type TestServer } from './helpers.ts';

function textItem(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    type: 'text',
    text: '第一行\n第二行',
    x: 0.3,
    y: 0.4,
    scale: 1,
    rotation: -5,
    zIndex: 3,
    width: 1.4,
    height: 0.7,
    fontFamily: 'fz-shuti',
    fontSize: 24,
    color: '#3a6f8a',
    bold: true,
    ...overrides,
  };
}

describe('随心贴：独立文本框服务端校验', () => {
  let server: TestServer;
  let dir: string;

  const getWall = async () => (await server.app.inject({ method: 'GET', url: '/api/wall' })).json();
  const saveWall = async (items: unknown[], wallId?: string) =>
    server.app.inject({ method: 'PUT', url: '/api/wall', payload: { wallId, items } });

  beforeAll(async () => {
    dir = await tempDir('memory-wall-text-');
    server = await startServer(dir);
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dir);
  });

  it('文字、字体、字号、颜色、加粗、宽高与层级保存后仍在', async () => {
    const wall = await getWall();
    const res = await saveWall([textItem('text-1')], wall.wall.currentWallId);
    expect(res.statusCode).toBe(200);
    const saved = res.json().items[0];
    expect(saved).toMatchObject({
      type: 'text',
      text: '第一行\n第二行',
      fontFamily: 'fz-shuti',
      fontSize: 24,
      color: '#3a6f8a',
      bold: true,
      width: 1.4,
      height: 0.7,
      zIndex: 3,
    });

    const reread = await getWall();
    expect(reread.wall.items[0]).toMatchObject({
      text: '第一行\n第二行',
      fontSize: 24,
      bold: true,
    });
  });

  it('超长文字截到 500 字，字号保存时不夹上限，缺省字体回退衬线', async () => {
    const wall = await getWall();
    const res = await saveWall(
      [
        textItem('text-2', {
          text: '字'.repeat(620),
          fontSize: 200,
          fontFamily: undefined,
          color: undefined,
          bold: false,
        }),
      ],
      wall.wall.currentWallId,
    );
    expect(res.statusCode).toBe(200);
    const saved = res.json().items[0];
    expect(saved.text).toHaveLength(500);
    expect(saved.fontSize).toBe(200);
    expect(saved.fontFamily).toBe('serif');
    expect(saved.color).toBe('#3a322a');
  });

  it('字号 0 或负数回退 18，正数字号即使很大也原样保存', async () => {
    const wall = await getWall();
    const res = await saveWall(
      [textItem('text-zero', { fontSize: 0 }), textItem('text-negative', { fontSize: -8 })],
      wall.wall.currentWallId,
    );
    expect(res.statusCode).toBe(200);
    expect(res.json().items.map((item: { fontSize: number }) => item.fontSize)).toEqual([18, 18]);

    const huge = await saveWall([textItem('text-huge', { fontSize: 480 })], wall.wall.currentWallId);
    expect(huge.statusCode).toBe(200);
    expect(huge.json().items[0].fontSize).toBe(480);

    const reread = await getWall();
    expect(reread.wall.items[0].fontSize).toBe(480);
  });

  it('非法颜色或字体整批拒绝，原有墙面保持不变', async () => {
    const wall = await getWall();
    const wallId = wall.wall.currentWallId;
    expect((await saveWall([textItem('keep-text')], wallId)).statusCode).toBe(200);

    const badColor = await saveWall(
      [textItem('keep-text'), textItem('bad-color', { color: 'red' })],
      wallId,
    );
    expect(badColor.statusCode).toBe(400);

    const badFont = await saveWall(
      [textItem('keep-text'), textItem('bad-font', { fontFamily: 'not-a-font' })],
      wallId,
    );
    expect(badFont.statusCode).toBe(400);

    const after = await getWall();
    expect(after.wall.items).toHaveLength(1);
    expect(after.wall.items[0].id).toBe('keep-text');
  });

  it('文字渐变随墙面保存，非法方向或颜色整批拒绝', async () => {
    const wall = await getWall();
    const wallId = wall.wall.currentWallId;
    const res = await saveWall(
      [
        textItem('grad-1', {
          colorGradient: { from: '#112233', to: '#AABBCC', direction: 'from-center' },
        }),
      ],
      wallId,
    );
    expect(res.statusCode).toBe(200);
    expect(res.json().items[0].colorGradient).toEqual({
      from: '#112233',
      to: '#aabbcc',
      direction: 'from-center',
    });
    const reread = await getWall();
    expect(reread.wall.items[0].colorGradient).toEqual({
      from: '#112233',
      to: '#aabbcc',
      direction: 'from-center',
    });

    // 方向不在列表内：整批拒绝
    const badDirection = await saveWall(
      [
        textItem('grad-2', {
          colorGradient: { from: '#112233', to: '#aabbcc', direction: 'diagonal' },
        }),
      ],
      wallId,
    );
    expect(badDirection.statusCode).toBe(400);

    // 渐变里的颜色不是 #rrggbb：整批拒绝
    const badColor = await saveWall(
      [
        textItem('grad-3', {
          colorGradient: { from: '#112233', to: 'red', direction: 'to-left' },
        }),
      ],
      wallId,
    );
    expect(badColor.statusCode).toBe(400);

    const after = await getWall();
    expect(after.wall.items).toHaveLength(1);
    expect(after.wall.items[0].id).toBe('grad-1');
  });
});
