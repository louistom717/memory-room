import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupDir, importOne, startServer, tempDir, type TestServer } from './helpers.ts';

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

  it('贴纸、便签与拍立得都可整圈旋转，归一化后落盘并在重启后保持', async () => {
    const sticker = await createSticker('转一圈');
    const note = (
      await server.app.inject({ method: 'POST', url: '/api/notes', payload: { text: '保持轻微倾斜' } })
    ).json();
    const photo = await importOne(server.app, 'wall-rotation.jpg', '#3a6f8a');
    const wall = (await server.app.inject({ method: 'GET', url: '/api/wall' })).json();

    const items = [
      ...wall.items,
      { id: 'spin-90', type: 'sticker', stickerId: sticker.id, x: 0.1, y: 0.2, scale: 1, rotation: 90, zIndex: 21 },
      { id: 'spin-180', type: 'sticker', stickerId: sticker.id, x: 0.2, y: 0.2, scale: 1, rotation: 180, zIndex: 22 },
      { id: 'spin-270', type: 'sticker', stickerId: sticker.id, x: 0.3, y: 0.2, scale: 1, rotation: 270, zIndex: 23 },
      { id: 'spin-neg', type: 'sticker', stickerId: sticker.id, x: 0.4, y: 0.2, scale: 1, rotation: -181, zIndex: 24 },
      { id: 'spin-old', type: 'sticker', stickerId: sticker.id, x: 0.5, y: 0.2, scale: 1, rotation: -12.3, zIndex: 25 },
      { id: 'tilt-note', type: 'note', noteId: note.id, x: 0.2, y: 0.7, scale: 1, rotation: 90, zIndex: 26 },
      { id: 'tilt-polaroid', type: 'polaroid', photoId: photo.id, x: 0.6, y: 0.7, scale: 1, rotation: -90, zIndex: 27 },
    ];
    const put = await server.app.inject({
      method: 'PUT',
      url: '/api/wall',
      payload: { wallId: wall.currentWallId, items },
    });
    expect(put.statusCode).toBe(200);

    const rotations = (body: { items: { id: string; rotation: number }[] }) =>
      new Map(body.items.map((entry) => [entry.id, entry.rotation]));
    const saved = rotations(put.json());
    expect(saved.get('spin-90')).toBe(90);
    expect(saved.get('spin-180')).toBe(180);
    expect(saved.get('spin-270')).toBe(-90);
    expect(saved.get('spin-neg')).toBe(179);
    // 旧数据里的轻微角度原样保留
    expect(saved.get('spin-old')).toBe(-12.3);
    // 便签与拍立得同样支持整圈旋转
    expect(saved.get('tilt-note')).toBe(90);
    expect(saved.get('tilt-polaroid')).toBe(-90);

    await server.close();
    server = await startServer(dir);
    const after = rotations((await server.app.inject({ method: 'GET', url: '/api/wall' })).json());
    expect(after.get('spin-90')).toBe(90);
    expect(after.get('spin-180')).toBe(180);
    expect(after.get('spin-270')).toBe(-90);
    expect(after.get('spin-neg')).toBe(179);
    expect(after.get('spin-old')).toBe(-12.3);
    expect(after.get('tilt-note')).toBe(90);
    expect(after.get('tilt-polaroid')).toBe(-90);
  });

  it('拍立得底部文字可选内置字体，非法值回落默认衬线，重启后保持', async () => {
    const photo = await importOne(server.app, 'wall-caption-font.jpg', '#8a6f3a');
    const wall = (await server.app.inject({ method: 'GET', url: '/api/wall' })).json();
    const items = [
      ...wall.items,
      { id: 'caption-font', type: 'polaroid', photoId: photo.id, caption: '有字体', captionFont: 'st-kaiti', x: 0.2, y: 0.2, scale: 1, rotation: 0, zIndex: 31 },
      { id: 'caption-sans', type: 'polaroid', photoId: photo.id, caption: '无衬线', captionFont: 'sans', x: 0.4, y: 0.2, scale: 1, rotation: 0, zIndex: 32 },
      { id: 'caption-bad', type: 'polaroid', photoId: photo.id, caption: '非法', captionFont: 'no-such-font', x: 0.6, y: 0.2, scale: 1, rotation: 0, zIndex: 33 },
    ];
    const put = await server.app.inject({
      method: 'PUT',
      url: '/api/wall',
      payload: { wallId: wall.currentWallId, items },
    });
    expect(put.statusCode).toBe(200);
    const byId = new Map(
      (put.json().items as { id: string; captionFont?: string }[]).map((entry) => [entry.id, entry]),
    );
    expect(byId.get('caption-font')?.captionFont).toBe('st-kaiti');
    expect(byId.get('caption-sans')?.captionFont).toBe('sans');
    // 非内置字体 id 直接忽略，保持默认衬线
    expect(byId.get('caption-bad')?.captionFont).toBeUndefined();

    await server.close();
    server = await startServer(dir);
    const after = (await server.app.inject({ method: 'GET', url: '/api/wall' })).json();
    const saved = new Map(
      (after.items as { id: string; captionFont?: string }[]).map((entry) => [entry.id, entry]),
    );
    expect(saved.get('caption-font')?.captionFont).toBe('st-kaiti');
    expect(saved.get('caption-sans')?.captionFont).toBe('sans');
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
