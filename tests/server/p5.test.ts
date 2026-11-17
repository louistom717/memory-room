import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupDir, importOne, startServer, tempDir, type TestServer } from './helpers.ts';
import { ITEM_MAX_COUNT } from '../../src/shared/exhibition.ts';

async function getExhibition(server: TestServer) {
  const res = await server.app.inject({ method: 'GET', url: '/api/exhibitions/main' });
  expect(res.statusCode).toBe(200);
  return res.json();
}

describe('P5 个人作品展：挂画、相框、展签与持久化', () => {
  let dataDir: string;
  let server: TestServer;
  let photoA: { id: string };
  let photoB: { id: string };

  beforeAll(async () => {
    dataDir = await tempDir('memory-p5-');
    server = await startServer(dataDir);
    photoA = await importOne(server.app, 'p5-a.jpg', '#7f6a52');
    photoB = await importOne(server.app, 'p5-b.jpg', '#4b6c7f');
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  it('空墙起手：挂上两件作品后读回相框、坐标、展签与更新时间', async () => {
    const initial = await getExhibition(server);
    expect(initial.items).toEqual([]);
    expect(initial.wallPaper).toBeTruthy();

    const res = await server.app.inject({
      method: 'PATCH',
      url: '/api/exhibitions/main',
      payload: {
        items: [
          { photoId: photoA.id, frame: 'wood', x: 0.24, y: 0.3, scale: 0.24, label: '海边的下午' },
          { photoId: photoB.id, frame: 'none', x: 0.68, y: 0.44, scale: 0.32, label: '' },
        ],
      },
    });
    expect(res.statusCode).toBe(200);
    const saved = res.json();
    expect(saved.items).toHaveLength(2);
    expect(saved.items[0].frame).toBe('wood');
    expect(saved.items[0].label).toBe('海边的下午');
    expect(saved.items[1].frame).toBe('none');
    expect(saved.items[0].z).not.toBeUndefined();
    expect(saved.updatedAt).toBeTruthy();

    const reread = await getExhibition(server);
    expect(reread.items).toHaveLength(2);
    expect(reread.items.map((item: { photoId: string }) => item.photoId)).toEqual([photoA.id, photoB.id]);
    expect(reread.items[0].x).toBeCloseTo(0.24, 4);
    expect(reread.items[1].y).toBeCloseTo(0.44, 4);
  });

  it('越界坐标与尺寸被夹紧，未知相框退回黑框，展签超长被截断', async () => {
    const res = await server.app.inject({
      method: 'PATCH',
      url: '/api/exhibitions/main',
      payload: {
        items: [
          { photoId: photoA.id, frame: 'gold', x: -3, y: 9, scale: 5, label: 'x'.repeat(200) },
          { photoId: photoB.id, frame: 'wood', x: 0.5, y: 0.5, scale: 0.001, label: '正常' },
        ],
      },
    });
    expect(res.statusCode).toBe(200);
    const items = res.json().items;
    expect(items[0].x).toBe(0);
    expect(items[0].y).toBe(1);
    expect(items[0].scale).toBe(0.6);
    expect(items[0].frame).toBe('black');
    expect(items[0].label).toHaveLength(80);
    expect(items[1].scale).toBe(0.06);
  });

  it('挂不存在的照片返回 400，且墙上的原有作品不受影响', async () => {
    const before = await getExhibition(server);
    const res = await server.app.inject({
      method: 'PATCH',
      url: '/api/exhibitions/main',
      payload: {
        items: [
          { photoId: photoA.id, x: 0.3, y: 0.3, scale: 0.2 },
          { photoId: 'no-such-photo', x: 0.6, y: 0.6, scale: 0.2 },
        ],
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('BAD_REQUEST');

    const after = await getExhibition(server);
    expect(after.items.map((item: { id: string }) => item.id)).toEqual(
      before.items.map((item: { id: string }) => item.id),
    );
  });

  it(`一面墙最多 ${ITEM_MAX_COUNT} 件作品，超出返回 400`, async () => {
    const items = Array.from({ length: ITEM_MAX_COUNT + 1 }, (_, index) => ({
      photoId: index % 2 === 0 ? photoA.id : photoB.id,
      x: 0.2,
      y: 0.3,
      scale: 0.12,
    }));
    const res = await server.app.inject({
      method: 'PATCH',
      url: '/api/exhibitions/main',
      payload: { items },
    });
    expect(res.statusCode).toBe(400);
  });

  it('取下作品只影响墙面，关掉服务再打开仍然只有取下后的那件', async () => {
    const res = await server.app.inject({
      method: 'PATCH',
      url: '/api/exhibitions/main',
      payload: {
        items: [{ id: 'keep-me', photoId: photoB.id, frame: 'wood', x: 0.42, y: 0.5, scale: 0.28, label: '留下的' }],
      },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().items).toHaveLength(1);
    expect(res.json().items[0].id).toBe('keep-me');

    // 照片本体仍在库里
    const photos = (await server.app.inject({ method: 'GET', url: '/api/photos' })).json();
    expect(photos.total).toBe(2);

    await server.close();
    server = await startServer(dataDir);
    const reopened = await getExhibition(server);
    expect(reopened.items).toHaveLength(1);
    expect(reopened.items[0].id).toBe('keep-me');
    expect(reopened.items[0].label).toBe('留下的');
    expect(reopened.items[0].frame).toBe('wood');
  });

  it('展厅改名后再读仍然是新名字', async () => {
    const res = await server.app.inject({
      method: 'PATCH',
      url: '/api/exhibitions/main',
      payload: { name: '秋天的房间' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().name).toBe('秋天的房间');
    expect((await getExhibition(server)).name).toBe('秋天的房间');
  });
});
