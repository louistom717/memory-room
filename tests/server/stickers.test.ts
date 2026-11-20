import { stat } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupDir, startServer, tempDir, type TestServer } from './helpers.ts';

/** 带透明通道的测试贴纸：中间一块半透明红圆。 */
async function makeStickerPng(width = 120, height = 90): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <rect width="${width}" height="${height}" fill="none"/>
      <circle cx="${width / 2}" cy="${height / 2}" r="${Math.min(width, height) / 3}" fill="#d93b3b" fill-opacity="0.9"/>
    </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

function stickerBody(png: Buffer, fields: Record<string, string> = {}): { payload: Buffer; headers: Record<string, string> } {
  const boundary = '----stickerboundary';
  const chunks: Buffer[] = [];
  for (const [name, value] of Object.entries(fields)) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
      ),
    );
  }
  chunks.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="sticker.png"\r\nContent-Type: image/png\r\n\r\n`,
    ),
  );
  chunks.push(png);
  chunks.push(Buffer.from(`\r\n--${boundary}--\r\n`));
  return {
    payload: Buffer.concat(chunks),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  };
}

describe('贴纸库', () => {
  let server: TestServer;
  let dir: string;

  beforeAll(async () => {
    dir = await tempDir('memory-stickers-');
    server = await startServer(dir);
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dir);
  });

  it('保存贴纸后能在库里看到，文件落在数据目录', async () => {
    const png = await makeStickerPng();
    const res = await server.app.inject({
      method: 'POST',
      url: '/api/stickers',
      ...stickerBody(png, { name: '红爱心' }),
    });
    expect(res.statusCode).toBe(200);
    const { sticker } = res.json();
    expect(sticker).toMatchObject({ name: '红爱心', width: 120, height: 90, source: 'cutout' });
    expect(sticker.path).toMatch(/^stickers\/[0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f-]+\.png$/);

    const abs = path.join(dir, ...sticker.path.split('/'));
    const info = await stat(abs);
    expect(info.size).toBeGreaterThan(0);

    const list = (await server.app.inject({ method: 'GET', url: '/api/stickers' })).json();
    expect(list.items).toHaveLength(1);
    expect(list.items[0].id).toBe(sticker.id);
  });

  it('没填名字时自动命名，抠图失败改用原图会记录 source', async () => {
    const res = await server.app.inject({
      method: 'POST',
      url: '/api/stickers',
      ...stickerBody(await makeStickerPng(64, 64), { source: 'original' }),
    });
    expect(res.statusCode).toBe(200);
    const { sticker } = res.json();
    expect(sticker.name).toBe('贴纸 2');
    expect(sticker.source).toBe('original');
  });

  it('可以改名，空名字会被拒绝', async () => {
    const list = (await server.app.inject({ method: 'GET', url: '/api/stickers' })).json();
    const target = list.items.find((item: { name: string }) => item.name === '红爱心');

    const renamed = await server.app.inject({
      method: 'PATCH',
      url: `/api/stickers/${target.id}`,
      payload: { name: '  小心心  ' },
    });
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json().sticker.name).toBe('小心心');

    const empty = await server.app.inject({
      method: 'PATCH',
      url: `/api/stickers/${target.id}`,
      payload: { name: '   ' },
    });
    expect(empty.statusCode).toBe(400);

    const missing = await server.app.inject({
      method: 'PATCH',
      url: '/api/stickers/not-exist',
      payload: { name: '随便' },
    });
    expect(missing.statusCode).toBe(404);
  });

  it('贴纸图片通过 /media 提供，内容就是保存的 PNG', async () => {
    const list = (await server.app.inject({ method: 'GET', url: '/api/stickers' })).json();
    const target = list.items[0];
    const res = await server.app.inject({ method: 'GET', url: `/media/sticker/${target.id}` });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('image/png');
    const meta = await sharp(res.rawPayload).metadata();
    expect(meta.width).toBe(target.width);
    expect(meta.height).toBe(target.height);
    expect(meta.hasAlpha).toBe(true);
  });

  it('删除贴纸会同时删掉索引与文件', async () => {
    const list = (await server.app.inject({ method: 'GET', url: '/api/stickers' })).json();
    const target = list.items[0];
    const abs = path.join(dir, ...target.path.split('/'));

    const res = await server.app.inject({ method: 'DELETE', url: `/api/stickers/${target.id}` });
    expect(res.statusCode).toBe(200);
    await expect(stat(abs)).rejects.toThrow();

    const after = (await server.app.inject({ method: 'GET', url: '/api/stickers' })).json();
    expect(after.items).toHaveLength(list.items.length - 1);

    const media = await server.app.inject({ method: 'GET', url: `/media/sticker/${target.id}` });
    expect(media.statusCode).toBe(404);
  });

  it('重启后贴纸库仍然在（写进 library/stickers.json）', async () => {
    const before = (await server.app.inject({ method: 'GET', url: '/api/stickers' })).json();
    expect(before.items.length).toBeGreaterThan(0);

    await server.close();
    server = await startServer(dir);

    const after = (await server.app.inject({ method: 'GET', url: '/api/stickers' })).json();
    expect(after.items.map((item: { id: string }) => item.id)).toEqual(
      before.items.map((item: { id: string }) => item.id),
    );
  });

  it('非图片内容会被拒绝', async () => {
    const { payload, headers } = stickerBody(Buffer.from('not an image'), { name: '假的' });
    const res = await server.app.inject({ method: 'POST', url: '/api/stickers', payload, headers });
    expect(res.statusCode).toBe(400);
  });
});
