import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupDir, startServer, tempDir, type TestServer } from './helpers.ts';

describe('界面文字大小：持久化与校验', () => {
  let dataDir: string;
  let server: TestServer;

  beforeAll(async () => {
    dataDir = await tempDir('memory-app-text-');
    server = await startServer(dataDir);
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  it('新用户默认 50%', async () => {
    const bootstrap = (await server.app.inject({ method: 'GET', url: '/api/bootstrap' })).json();
    expect(bootstrap.app.ui.appTextScale).toBe(50);
  });

  it('调整后立即生效，重启后仍保留', async () => {
    const res = await server.app.inject({
      method: 'PATCH',
      url: '/api/app',
      payload: { appTextScale: 50 },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().app.ui.appTextScale).toBe(50);

    await server.close();
    server = await startServer(dataDir);

    const bootstrap = (await server.app.inject({ method: 'GET', url: '/api/bootstrap' })).json();
    expect(bootstrap.app.ui.appTextScale).toBe(50);
  });

  it('调整到非默认值后重启仍保留', async () => {
    const res = await server.app.inject({
      method: 'PATCH',
      url: '/api/app',
      payload: { appTextScale: 115 },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().app.ui.appTextScale).toBe(115);

    await server.close();
    server = await startServer(dataDir);

    const bootstrap = (await server.app.inject({ method: 'GET', url: '/api/bootstrap' })).json();
    expect(bootstrap.app.ui.appTextScale).toBe(115);
  });

  it('越界值夹紧到 25–300，非数字返回 400 且不改旧值', async () => {
    const low = await server.app.inject({
      method: 'PATCH',
      url: '/api/app',
      payload: { appTextScale: 5 },
    });
    expect(low.statusCode).toBe(200);
    expect(low.json().app.ui.appTextScale).toBe(25);

    const high = await server.app.inject({
      method: 'PATCH',
      url: '/api/app',
      payload: { appTextScale: 999 },
    });
    expect(high.statusCode).toBe(200);
    expect(high.json().app.ui.appTextScale).toBe(300);

    const bad = await server.app.inject({
      method: 'PATCH',
      url: '/api/app',
      payload: { appTextScale: 'large' },
    });
    expect(bad.statusCode).toBe(400);

    const still = (await server.app.inject({ method: 'GET', url: '/api/bootstrap' })).json();
    expect(still.app.ui.appTextScale).toBe(300);
  });
});
