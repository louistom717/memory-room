import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupDir, importOne, startServer, tempDir, type TestServer } from './helpers.ts';

describe('多展厅与多面展墙', () => {
  let dataDir: string;
  let server: TestServer;
  let photoA: { id: string };
  let photoB: { id: string };
  let hallId: string;
  let secondWallId: string;

  beforeAll(async () => {
    dataDir = await tempDir('memory-halls-');
    server = await startServer(dataDir);
    photoA = await importOne(server.app, 'hall-a.jpg', '#aa4433');
    photoB = await importOne(server.app, 'hall-b.jpg', '#3344aa');
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  const work = (id: string, photoId: string) => ({
    id,
    photoId,
    frame: 'black',
    x: 0.2,
    y: 0.2,
    scale: 0.26,
    label: '',
    z: 1,
  });

  it('默认有一间带一面墙的展厅，并且可以新建展厅和展墙', async () => {
    const list = await server.app.inject({ method: 'GET', url: '/api/exhibitions' });
    expect(list.statusCode).toBe(200);
    const halls = list.json();
    expect(halls).toHaveLength(1);
    expect(halls[0].walls).toHaveLength(1);

    const created = await server.app.inject({
      method: 'POST',
      url: '/api/exhibitions',
      payload: { name: '二楼小展厅' },
    });
    expect(created.statusCode).toBe(201);
    const hall = created.json();
    expect(hall.name).toBe('二楼小展厅');
    expect(hall.walls).toHaveLength(1);
    expect(hall.walls[0].items).toEqual([]);
    hallId = hall.id;

    const addedWall = await server.app.inject({
      method: 'POST',
      url: `/api/exhibitions/${hallId}/walls`,
      payload: { name: '东墙' },
    });
    expect(addedWall.statusCode).toBe(201);
    const hallWithTwoWalls = addedWall.json();
    expect(hallWithTwoWalls.walls).toHaveLength(2);
    expect(hallWithTwoWalls.walls[1].name).toBe('东墙');
    secondWallId = hallWithTwoWalls.walls[1].id;

    const detail = await server.app.inject({ method: 'GET', url: `/api/exhibitions/${hallId}` });
    expect(detail.statusCode).toBe(200);
    expect(detail.json().walls).toHaveLength(2);
  });

  it('两面墙各自保存作品，互不覆盖', async () => {
    const east = await server.app.inject({
      method: 'PATCH',
      url: `/api/exhibitions/${hallId}/walls/${secondWallId}`,
      payload: { items: [work('east-1', photoA.id)] },
    });
    expect(east.statusCode).toBe(200);
    expect(east.json().walls[1].items).toHaveLength(1);
    expect(east.json().walls[0].items).toHaveLength(0);

    const firstWallId = east.json().walls[0].id;
    const first = await server.app.inject({
      method: 'PATCH',
      url: `/api/exhibitions/${hallId}/walls/${firstWallId}`,
      payload: { items: [work('first-1', photoB.id), work('first-2', photoA.id)] },
    });
    expect(first.statusCode).toBe(200);
    expect(first.json().walls[0].items.map((item: { id: string }) => item.id)).toEqual([
      'first-1',
      'first-2',
    ]);
    expect(first.json().walls[1].items.map((item: { id: string }) => item.id)).toEqual(['east-1']);

    const detail = await server.app.inject({ method: 'GET', url: `/api/exhibitions/${hallId}` });
    expect(detail.json().walls[0].items).toHaveLength(2);
    expect(detail.json().walls[1].items).toHaveLength(1);
  });

  it('删除照片会从所有展墙移除，包括第二面墙', async () => {
    const refs = await server.app.inject({ method: 'GET', url: `/api/photos/${photoA.id}/refs` });
    expect(refs.json().count).toBeGreaterThan(0);

    const removed = await server.app.inject({ method: 'DELETE', url: `/api/photos/${photoA.id}?force=1` });
    expect(removed.statusCode).toBe(200);

    const detail = await server.app.inject({ method: 'GET', url: `/api/exhibitions/${hallId}` });
    const walls = detail.json().walls as { items: { photoId: string }[] }[];
    expect(walls.every((wall) => wall.items.every((item) => item.photoId !== photoA.id))).toBe(true);
    // 另一张照片还在，不会误删整面墙
    expect(walls[0].items.map((item) => item.photoId)).toEqual([photoB.id]);
    expect(walls[1].items).toHaveLength(0);
  });

  it('保存用户拖拽相框后的自定义宽高，并把越界尺寸夹回墙面', async () => {
    const detail = await server.app.inject({ method: 'GET', url: `/api/exhibitions/${hallId}` });
    const firstWallId = detail.json().walls[0].id;

    const shaped = await server.app.inject({
      method: 'PATCH',
      url: `/api/exhibitions/${hallId}/walls/${firstWallId}`,
      payload: { items: [{ ...work('shape-1', photoB.id), w: 0.42, h: 0.16 }] },
    });
    expect(shaped.statusCode).toBe(200);
    expect(shaped.json().walls[0].items[0]).toMatchObject({ id: 'shape-1', w: 0.42, h: 0.16 });

    const clamped = await server.app.inject({
      method: 'PATCH',
      url: `/api/exhibitions/${hallId}/walls/${firstWallId}`,
      payload: { items: [{ ...work('shape-2', photoB.id), w: 5, h: 0.001 }] },
    });
    expect(clamped.statusCode).toBe(200);
    expect(clamped.json().walls[0].items[0].w).toBe(1);
    expect(clamped.json().walls[0].items[0].h).toBe(0.04);

    const reloaded = await server.app.inject({ method: 'GET', url: `/api/exhibitions/${hallId}` });
    expect(reloaded.json().walls[0].items[0]).toMatchObject({ w: 1, h: 0.04 });
  });

  it('保存拖拽后的展签位置与字号，越界值被夹回墙面', async () => {
    const detail = await server.app.inject({ method: 'GET', url: `/api/exhibitions/${hallId}` });
    const firstWallId = detail.json().walls[0].id;

    const saved = await server.app.inject({
      method: 'PATCH',
      url: `/api/exhibitions/${hallId}/walls/${firstWallId}`,
      payload: {
        items: [
          {
            ...work('label-1', photoB.id),
            label: '2024 年夏，青岛',
            labelX: 0.36,
            labelY: 0.72,
            labelSize: 18,
          },
        ],
      },
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json().walls[0].items[0]).toMatchObject({
      labelX: 0.36,
      labelY: 0.72,
      labelSize: 18,
    });

    const clamped = await server.app.inject({
      method: 'PATCH',
      url: `/api/exhibitions/${hallId}/walls/${firstWallId}`,
      payload: {
        items: [{ ...work('label-2', photoB.id), label: '太靠外', labelX: -2, labelY: 9, labelSize: 99 }],
      },
    });
    expect(clamped.json().walls[0].items[0]).toMatchObject({ labelX: 0, labelY: 1, labelSize: 32 });

    const reloaded = await server.app.inject({ method: 'GET', url: `/api/exhibitions/${hallId}` });
    expect(reloaded.json().walls[0].items[0]).toMatchObject({ labelX: 0, labelY: 1, labelSize: 32 });
  });

  it('墙面可以拖动调整顺序，也可以右键删除；最后一面墙不可删', async () => {
    const detail = await server.app.inject({ method: 'GET', url: `/api/exhibitions/${hallId}` });
    const [{ id: firstWallId }, secondWall] = detail.json().walls as { id: string; name: string }[];
    expect(secondWall.id).toBe(secondWallId);

    const reordered = await server.app.inject({
      method: 'PUT',
      url: `/api/exhibitions/${hallId}/walls/order`,
      payload: { wallIds: [secondWallId, firstWallId] },
    });
    expect(reordered.statusCode, reordered.body).toBe(200);
    expect(reordered.json().walls.map((wall: { id: string }) => wall.id)).toEqual([
      secondWallId,
      firstWallId,
    ]);

    const incomplete = await server.app.inject({
      method: 'PUT',
      url: `/api/exhibitions/${hallId}/walls/order`,
      payload: { wallIds: [secondWallId] },
    });
    expect(incomplete.statusCode).toBe(400);

    const deleted = await server.app.inject({
      method: 'DELETE',
      url: `/api/exhibitions/${hallId}/walls/${firstWallId}`,
    });
    expect(deleted.statusCode).toBe(200);
    expect(deleted.json().walls.map((wall: { id: string }) => wall.id)).toEqual([secondWallId]);

    const missing = await server.app.inject({
      method: 'DELETE',
      url: `/api/exhibitions/${hallId}/walls/nope`,
    });
    expect(missing.statusCode).toBe(404);

    const last = await server.app.inject({
      method: 'DELETE',
      url: `/api/exhibitions/${hallId}/walls/${secondWallId}`,
    });
    expect(last.statusCode).toBe(400);
    expect(last.json().error.message).toContain('至少保留一面墙');

    const reloaded = await server.app.inject({ method: 'GET', url: `/api/exhibitions/${hallId}` });
    expect(reloaded.json().walls).toHaveLength(1);
    expect(reloaded.json().walls[0].id).toBe(secondWallId);
  });

  it('拒绝不存在的展厅与展墙', async () => {
    expect((await server.app.inject({ method: 'GET', url: '/api/exhibitions/nope' })).statusCode).toBe(404);
    const missingWall = await server.app.inject({
      method: 'PATCH',
      url: `/api/exhibitions/${hallId}/walls/nope`,
      payload: { items: [] },
    });
    expect(missingWall.statusCode).toBe(404);
  });
});
