import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupDir, startServer, tempDir, type TestServer } from './helpers.ts';

async function makePng(width = 80, height = 60): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <rect width="${width}" height="${height}" fill="none"/>
      <circle cx="${width / 2}" cy="${height / 2}" r="${Math.min(width, height) / 3}" fill="#2a6f97"/>
    </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

function stickerBody(png: Buffer, name: string): { payload: Buffer; headers: Record<string, string> } {
  const boundary = '----wallsticker';
  const chunks = [
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="name"\r\n\r\n${name}\r\n`),
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="s.png"\r\nContent-Type: image/png\r\n\r\n`,
    ),
    png,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ];
  return {
    payload: Buffer.concat(chunks),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  };
}

describe('随心贴：贴纸上墙', () => {
  let server: TestServer;
  let dir: string;

  const createSticker = async (name: string) => {
    const res = await server.app.inject({
      method: 'POST',
      url: '/api/stickers',
      ...stickerBody(await makePng(), name),
    });
    expect(res.statusCode).toBe(200);
    return res.json().sticker as { id: string; name: string };
  };

  beforeAll(async () => {
    dir = await tempDir('memory-wall-stickers-');
    server = await startServer(dir);
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dir);
  });

  it('贴上墙后的位置、尺寸、旋转与层级都会存下来，重启后还在', async () => {
    const sticker = await createSticker('小星球');
    const wall = (await server.app.inject({ method: 'GET', url: '/api/wall' })).json();

    const items = [
      {
        id: 'sticker-item-1',
        type: 'sticker',
        stickerId: sticker.id,
        x: 0.42,
        y: 1.35,
        scale: 1.4,
        rotation: -12,
        zIndex: 7,
        width: 1.2,
        height: 0.8,
      },
    ];
    const saved = await server.app.inject({
      method: 'PUT',
      url: '/api/wall',
      payload: { wallId: wall.currentWallId, items, wallpaper: wall.wallpaper },
    });
    expect(saved.statusCode).toBe(200);
    const item = saved.json().items[0];
    expect(item).toMatchObject({
      id: 'sticker-item-1',
      type: 'sticker',
      stickerId: sticker.id,
      zIndex: 7,
      scale: 1.4,
      rotation: -12,
      width: 1.2,
      height: 0.8,
    });
    // 允许移出首屏：坐标不裁剪到 0–1
    expect(item.x).toBeCloseTo(0.42, 3);
    expect(item.y).toBeCloseTo(1.35, 3);

    await server.close();
    server = await startServer(dir);
    const after = (await server.app.inject({ method: 'GET', url: '/api/wall' })).json();
    expect(after.items).toHaveLength(1);
    expect(after.items[0]).toMatchObject({ stickerId: sticker.id, y: 1.35, zIndex: 7 });
  });

  it('引用不存在的贴纸会被拒绝，墙面保持原样', async () => {
    const wall = (await server.app.inject({ method: 'GET', url: '/api/wall' })).json();
    const res = await server.app.inject({
      method: 'PUT',
      url: '/api/wall',
      payload: {
        wallId: wall.currentWallId,
        items: [
          ...wall.items,
          { id: 'ghost', type: 'sticker', stickerId: 'no-such-sticker', x: 0.2, y: 0.2, scale: 1, rotation: 0, zIndex: 9 },
        ],
      },
    });
    expect(res.statusCode).toBe(400);
    const after = (await server.app.inject({ method: 'GET', url: '/api/wall' })).json();
    expect(after.items).toHaveLength(wall.items.length);
  });

  it('删除贴纸会清掉墙上的引用，其它贴纸不受影响', async () => {
    const doomed = await createSticker('要删的');
    const keep = await createSticker('留下的');
    const wall = (await server.app.inject({ method: 'GET', url: '/api/wall' })).json();

    const items = [
      ...wall.items,
      { id: 'doomed-1', type: 'sticker', stickerId: doomed.id, x: 0.1, y: 0.1, scale: 1, rotation: 0, zIndex: 11 },
      { id: 'doomed-2', type: 'sticker', stickerId: doomed.id, x: 0.6, y: 0.6, scale: 1, rotation: 3, zIndex: 12 },
      { id: 'keep-1', type: 'sticker', stickerId: keep.id, x: 0.8, y: 0.3, scale: 1, rotation: 0, zIndex: 13 },
    ];
    const put = await server.app.inject({
      method: 'PUT',
      url: '/api/wall',
      payload: { wallId: wall.currentWallId, items },
    });
    expect(put.statusCode).toBe(200);
    expect(put.json().items).toHaveLength(items.length);

    const del = await server.app.inject({ method: 'DELETE', url: `/api/stickers/${doomed.id}` });
    expect(del.statusCode).toBe(200);
    expect(del.json().removedFromWalls).toBe(2);

    const after = (await server.app.inject({ method: 'GET', url: '/api/wall' })).json();
    const ids = after.items.map((entry: { id: string }) => entry.id);
    expect(ids).not.toContain('doomed-1');
    expect(ids).not.toContain('doomed-2');
    expect(ids).toContain('keep-1');
    expect(ids).toContain('sticker-item-1');
  });
});
