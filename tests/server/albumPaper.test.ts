import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupDir, importOne, startServer, tempDir, type TestServer } from './helpers.ts';

describe('影集内页纸张：按影集保存并校验颜色', () => {
  let dataDir: string;
  let server: TestServer;
  let photoId: string;

  beforeAll(async () => {
    dataDir = await tempDir('memory-album-paper-');
    server = await startServer(dataDir);
    photoId = (await importOne(server.app)).id;
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  it('创建时保存纸张覆盖，读取原样返回', async () => {
    const created = await server.app.inject({
      method: 'POST',
      url: '/api/albums',
      payload: {
        title: '纸张测试',
        photoIds: [photoId],
        paper: { background: '#FBFAF5', ink: '#1B1B1B' },
      },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json().paper).toEqual({ background: '#fbfaf5', ink: '#1b1b1b' });

    const detail = await server.app.inject({ method: 'GET', url: `/api/albums/${created.json().id}` });
    expect(detail.json().album.paper).toEqual({ background: '#fbfaf5', ink: '#1b1b1b' });
  });

  it('传 null 表示跟随封面预设；非法颜色同样回落为跟随', async () => {
    const created = await server.app.inject({
      method: 'POST',
      url: '/api/albums',
      payload: { title: '跟随封面', photoIds: [photoId], paper: { background: 'cream', ink: '#222' } },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json().paper).toBeNull();

    const id = created.json().id;
    const patched = await server.app.inject({
      method: 'PATCH',
      url: `/api/albums/${id}`,
      payload: { paper: { background: '#eef2f6', ink: '#2f4a63' } },
    });
    expect(patched.statusCode).toBe(200);
    expect(patched.json().paper).toEqual({ background: '#eef2f6', ink: '#2f4a63' });

    const cleared = await server.app.inject({
      method: 'PATCH',
      url: `/api/albums/${id}`,
      payload: { paper: null },
    });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json().paper).toBeNull();
  });
});
