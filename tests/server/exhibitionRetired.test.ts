import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupDir, importOne, startServer, tempDir, type TestServer } from './helpers.ts';

describe('个人作品展下线：升级时清空已有展厅与墙面数据', () => {
  let dataDir: string;
  let server: TestServer;
  let photoId = '';

  beforeAll(async () => {
    dataDir = await tempDir('memory-retire-');
    server = await startServer(dataDir);

    photoId = (await importOne(server.app, 'retire.jpg', '#557799')).id;
    const hang = await server.app.inject({
      method: 'PATCH',
      url: '/api/exhibitions/main',
      payload: {
        name: '旧展厅',
        items: [{ photoId, x: 0.4, y: 0.3, scale: 0.3, frame: 'black', label: '挂在旧展厅' }],
      },
    });
    expect(hang.statusCode).toBe(200);

    const beforeRefs = (await server.app.inject({ method: 'GET', url: `/api/photos/${photoId}/refs` })).json();
    expect(beforeRefs.refs.some((ref: { module: string }) => ref.module === 'exhibition')).toBe(true);

    // 模拟升级前的数据目录：app.json 还没有下线迁移标记
    const appFile = path.join(dataDir, 'app.json');
    const app = JSON.parse(await readFile(appFile, 'utf8'));
    delete app.ui.exhibitionsRetiredAt;
    await writeFile(appFile, JSON.stringify(app), 'utf8');
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  it('升级后展厅与墙面布置清空，照片与其它数据不受影响', async () => {
    await server.close();
    server = await startServer(dataDir);

    const halls = (await server.app.inject({ method: 'GET', url: '/api/exhibitions' })).json();
    expect(halls).toEqual([]);
    const main = await server.app.inject({ method: 'GET', url: '/api/exhibitions/main' });
    expect(main.json().items ?? []).toEqual([]);

    // 照片还在，引用清单里不再有展厅
    const photos = (await server.app.inject({ method: 'GET', url: '/api/photos' })).json();
    expect(photos.items.map((photo: { id: string }) => photo.id)).toContain(photoId);
    const refs = (await server.app.inject({ method: 'GET', url: `/api/photos/${photoId}/refs` })).json();
    expect(refs.refs.some((ref: { module: string }) => ref.module === 'exhibition')).toBe(false);
  });

  it('清空结果已经落盘，再次启动仍为空，不会补回默认展厅', async () => {
    const raw = JSON.parse(await readFile(path.join(dataDir, 'library', 'exhibitions.json'), 'utf8'));
    expect(raw.exhibitions).toEqual([]);

    await server.close();
    server = await startServer(dataDir);
    expect((await server.app.inject({ method: 'GET', url: '/api/exhibitions' })).json()).toEqual([]);
  });

  it('只在升级时清空一次，之后新建的展厅数据会正常保留', async () => {
    const created = await server.app.inject({ method: 'POST', url: '/api/exhibitions', payload: { name: '新展厅' } });
    expect(created.statusCode).toBe(201);

    await server.close();
    server = await startServer(dataDir);
    const halls = (await server.app.inject({ method: 'GET', url: '/api/exhibitions' })).json();
    expect(halls.map((hall: { name: string }) => hall.name)).toContain('新展厅');
  });
});
