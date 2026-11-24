import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupDir, importOne, startServer, tempDir, type TestServer } from './helpers.ts';

describe('随心贴按墙面分别保存', () => {
  let dataDir: string;
  let server: TestServer;
  let noteId = '';
  let photoId = '';

  beforeAll(async () => {
    dataDir = await tempDir('memory-wall-multi-');
    server = await startServer(dataDir);
    photoId = (await importOne(server.app)).id;
    const noteRes = await server.app.inject({
      method: 'POST',
      url: '/api/notes',
      payload: { text: '第一面墙的便签', sourceModule: 'wall' },
    });
    expect(noteRes.statusCode).toBe(201);
    noteId = noteRes.json().id;
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  it('默认有一面墙，返回 walls 与 currentWallId', async () => {
    const res = await server.app.inject({ method: 'GET', url: '/api/wall' });
    expect(res.statusCode).toBe(200);
    const data = res.json();
    expect(data.walls).toHaveLength(1);
    expect(data.currentWallId).toBe(data.walls[0].wallId);
    expect(data.walls[0].items).toEqual([]);
  });

  it('新建墙面得到空白墙，并成为当前墙面', async () => {
    const res = await server.app.inject({ method: 'POST', url: '/api/walls' });
    expect(res.statusCode).toBe(200);
    const data = res.json();
    expect(data.walls).toHaveLength(2);
    expect(data.wall.wallId).toBe(data.currentWallId);
    expect(data.wall.items).toEqual([]);
    expect(data.wall.customWallpapers).toEqual([]);
  });

  it('每面墙独立保存墙纸、便签与自定义墙纸，互不影响', async () => {
    const created = await server.app.inject({ method: 'POST', url: '/api/walls' });
    const wallId = created.json().currentWallId as string;

    const save = await server.app.inject({
      method: 'PUT',
      url: `/api/walls/${wallId}`,
      payload: {
        wallpaper: 'linen',
        backgroundImage: photoId,
        customWallpapers: [photoId],
        items: [
          {
            id: 'far-note',
            type: 'note',
            noteId,
            paperColor: '#f3e7c9',
            x: 3.5,
            y: -2.25,
            scale: 1,
            rotation: 0,
            zIndex: 1,
          },
        ],
      },
    });
    expect(save.statusCode).toBe(200);
    const state = save.json();
    const target = state.walls.find((wall: { wallId: string }) => wall.wallId === wallId);
    expect(target.wallpaper).toBe('linen');
    expect(target.backgroundImage).toBe(photoId);
    expect(target.customWallpapers).toEqual([photoId]);
    // 越界坐标不再夹取
    expect(target.items[0].x).toBe(3.5);
    expect(target.items[0].y).toBe(-2.25);

    const other = state.walls.filter((wall: { wallId: string }) => wall.wallId !== wallId);
    expect(other.every((wall: { wallpaper: string }) => wall.wallpaper !== 'linen')).toBe(true);
    expect(other.every((wall: { items: unknown[] }) => wall.items.length === 0)).toBe(true);
  });

  it('未知墙面拒绝写入，切换到不存在的墙也拒绝', async () => {
    const save = await server.app.inject({
      method: 'PUT',
      url: '/api/walls/wall-ghost',
      payload: { wallpaper: 'cork', items: [] },
    });
    expect(save.statusCode).toBe(400);

    const select = await server.app.inject({
      method: 'PUT',
      url: '/api/walls/current',
      payload: { wallId: 'wall-ghost' },
    });
    expect(select.statusCode).toBe(400);

    const del = await server.app.inject({ method: 'DELETE', url: '/api/walls/wall-ghost' });
    expect(del.statusCode).toBe(400);
  });

  it('可以切换当前墙面，删除后自动落到剩下的墙', async () => {
    const before = (await server.app.inject({ method: 'GET', url: '/api/wall' })).json();
    const first = before.walls[0].wallId as string;
    const select = await server.app.inject({
      method: 'PUT',
      url: '/api/walls/current',
      payload: { wallId: first },
    });
    expect(select.statusCode).toBe(200);
    expect(select.json().currentWallId).toBe(first);

    let state = select.json();
    while (state.walls.length > 1) {
      const current = state.currentWallId as string;
      const removed = await server.app.inject({ method: 'DELETE', url: `/api/walls/${current}` });
      expect(removed.statusCode).toBe(200);
      const next = removed.json();
      expect(next.currentWallId).toBe(next.walls[0].wallId);
      state = next;
    }

    const last = (await server.app.inject({ method: 'GET', url: '/api/wall' })).json();
    const refused = await server.app.inject({
      method: 'DELETE',
      url: `/api/walls/${last.walls[0].wallId}`,
    });
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error.message).toContain('最后一面墙');
  });
});

describe('墙面命名', () => {
  let dataDir: string;
  let server: TestServer;

  beforeAll(async () => {
    dataDir = await tempDir('memory-wall-name-');
    server = await startServer(dataDir);
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  it('新建墙面时可以直接命名，名称去掉首尾空白', async () => {
    const res = await server.app.inject({
      method: 'POST',
      url: '/api/walls',
      payload: { name: '  工作台  ' },
    });
    expect(res.statusCode).toBe(200);
    const data = res.json();
    expect(data.wall.wallId).toBe(data.currentWallId);
    expect(data.wall.name).toBe('工作台');
  });

  it('没给名字时沿用默认的「墙面 N」，空名字也回退默认', async () => {
    const before = (await server.app.inject({ method: 'GET', url: '/api/wall' })).json();
    const plain = await server.app.inject({ method: 'POST', url: '/api/walls' });
    expect(plain.statusCode).toBe(200);
    expect(plain.json().wall.name).toBe(`墙面 ${before.walls.length + 1}`);

    const blank = await server.app.inject({
      method: 'POST',
      url: '/api/walls',
      payload: { name: '   ' },
    });
    expect(blank.statusCode).toBe(200);
    // 空白名等同于没填，回退成默认的「墙面 N」
    expect(blank.json().wall.name).toBe(`墙面 ${before.walls.length + 2}`);
  });

  it('PATCH 改名只动名称，便签与墙纸保持不变；传 null 恢复默认名', async () => {
    const created = await server.app.inject({
      method: 'POST',
      url: '/api/walls',
      payload: { name: '旧名字' },
    });
    const wallId = created.json().currentWallId as string;
    await server.app.inject({
      method: 'PUT',
      url: `/api/walls/${wallId}`,
      payload: { wallpaper: 'dusk', items: [] },
    });

    const renamed = await server.app.inject({
      method: 'PATCH',
      url: `/api/walls/${wallId}`,
      payload: { name: '旅行收集' },
    });
    expect(renamed.statusCode).toBe(200);
    const target = renamed.json().walls.find((wall: { wallId: string }) => wall.wallId === wallId);
    expect(target.name).toBe('旅行收集');
    expect(target.wallpaper).toBe('dusk');

    const cleared = await server.app.inject({
      method: 'PATCH',
      url: `/api/walls/${wallId}`,
      payload: { name: null },
    });
    expect(cleared.statusCode).toBe(200);
    const afterClear = cleared.json().walls.find((wall: { wallId: string }) => wall.wallId === wallId);
    expect(afterClear.name).toBeUndefined();
    expect(afterClear.wallpaper).toBe('dusk');
  });

  it('未知墙面或缺少名称字段时拒绝改名', async () => {
    const ghost = await server.app.inject({
      method: 'PATCH',
      url: '/api/walls/wall-ghost',
      payload: { name: '不存在' },
    });
    expect(ghost.statusCode).toBe(400);

    const state = (await server.app.inject({ method: 'GET', url: '/api/wall' })).json();
    const missing = await server.app.inject({
      method: 'PATCH',
      url: `/api/walls/${state.currentWallId}`,
      payload: {},
    });
    expect(missing.statusCode).toBe(400);
    expect(missing.json().error.message).toContain('名称');
  });

  it('改名后重启服务仍然保留自定义名称', async () => {
    const created = await server.app.inject({
      method: 'POST',
      url: '/api/walls',
      payload: { name: '重启也在' },
    });
    const wallId = created.json().currentWallId as string;

    await server.close();
    server = await startServer(dataDir);

    const reloaded = (await server.app.inject({ method: 'GET', url: '/api/wall' })).json();
    const target = reloaded.walls.find((wall: { wallId: string }) => wall.wallId === wallId);
    expect(target.name).toBe('重启也在');
    expect(reloaded.currentWallId).toBe(wallId);
  });
});

describe('旧版单墙文件自动迁移', () => {
  let dataDir: string;
  let server: TestServer;

  beforeAll(async () => {
    dataDir = await tempDir('memory-wall-legacy-');
    await mkdir(path.join(dataDir, 'library'), { recursive: true });
    await writeFile(
      path.join(dataDir, 'library', 'wall.json'),
      JSON.stringify({
        version: 1,
        wall: {
          wallId: 'legacy',
          wallpaper: 'linen',
          backgroundImage: null,
          customPapers: [],
          items: [
            {
              id: 'legacy-note',
              type: 'note',
              noteId: 'note-legacy',
              paperColor: '#f3e7c9',
              x: 0.42,
              y: 0.17,
              scale: 1.1,
              rotation: -2,
              zIndex: 3,
            },
          ],
        },
      }),
      'utf8',
    );
    server = await startServer(dataDir);
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  it('读入后变成第一面墙，便签、墙纸与坐标都保留', async () => {
    const res = await server.app.inject({ method: 'GET', url: '/api/wall' });
    expect(res.statusCode).toBe(200);
    const data = res.json();
    expect(data.walls).toHaveLength(1);
    expect(data.currentWallId).toBe('legacy');
    expect(data.wall.wallId).toBe('legacy');
    expect(data.wall.wallpaper).toBe('linen');
    expect(data.wall.items).toHaveLength(1);
    expect(data.wall.items[0]).toMatchObject({
      id: 'legacy-note',
      noteId: 'note-legacy',
      x: 0.42,
      y: 0.17,
    });
  });
});
