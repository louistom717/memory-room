import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupDir, startServer, tempDir, type TestServer } from './helpers.ts';

describe('应用字体：持久化与校验', () => {
  let dataDir: string;
  let server: TestServer;

  beforeAll(async () => {
    dataDir = await tempDir('memory-app-font-');
    server = await startServer(dataDir);
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  it('新用户默认不覆盖字体', async () => {
    const bootstrap = (await server.app.inject({ method: 'GET', url: '/api/bootstrap' })).json();
    expect(bootstrap.app.ui.appFont ?? null).toBeNull();
  });

  it('保存内置字体后立即返回，重启后仍在', async () => {
    const res = await server.app.inject({
      method: 'PATCH',
      url: '/api/app',
      payload: { appFont: 'st-kaiti' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().app.ui.appFont).toBe('st-kaiti');

    await server.close();
    server = await startServer(dataDir);

    const bootstrap = (await server.app.inject({ method: 'GET', url: '/api/bootstrap' })).json();
    expect(bootstrap.app.ui.appFont).toBe('st-kaiti');
  });

  it('serif / sans 与清空都可保存，未知字体返回 400 且不改动旧值', async () => {
    const sans = await server.app.inject({
      method: 'PATCH',
      url: '/api/app',
      payload: { appFont: 'sans' },
    });
    expect(sans.statusCode).toBe(200);
    expect(sans.json().app.ui.appFont).toBe('sans');

    const bad = await server.app.inject({
      method: 'PATCH',
      url: '/api/app',
      payload: { appFont: 'not-a-font' },
    });
    expect(bad.statusCode).toBe(400);

    const still = (await server.app.inject({ method: 'GET', url: '/api/bootstrap' })).json();
    expect(still.app.ui.appFont).toBe('sans');

    const cleared = await server.app.inject({
      method: 'PATCH',
      url: '/api/app',
      payload: { appFont: null },
    });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json().app.ui.appFont).toBeNull();
  });
});
