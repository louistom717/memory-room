import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupDir, startServer, tempDir, type TestServer } from './helpers.ts';

describe('首次打开提示：只出现一次并持久化', () => {
  let dataDir: string;
  let server: TestServer;

  beforeAll(async () => {
    dataDir = await tempDir('memory-first-hint-');
    server = await startServer(dataDir);
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  it('新数据目录尚未展示过提示', async () => {
    const bootstrap = (await server.app.inject({ method: 'GET', url: '/api/bootstrap' })).json();
    expect(bootstrap.app.ui.toolbarHintSeen).toBe(false);
  });

  it('标记后重启仍保持已展示', async () => {
    const res = await server.app.inject({
      method: 'PATCH',
      url: '/api/app',
      payload: { toolbarHintSeen: true },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().app.ui.toolbarHintSeen).toBe(true);

    await server.close();
    server = await startServer(dataDir);
    const bootstrap = (await server.app.inject({ method: 'GET', url: '/api/bootstrap' })).json();
    expect(bootstrap.app.ui.toolbarHintSeen).toBe(true);
  });

  it('重复标记不会报错，其它应用设置不受影响', async () => {
    const before = (await server.app.inject({ method: 'GET', url: '/api/bootstrap' })).json();
    const again = await server.app.inject({
      method: 'PATCH',
      url: '/api/app',
      payload: { toolbarHintSeen: true },
    });
    expect(again.statusCode).toBe(200);

    const after = (await server.app.inject({ method: 'GET', url: '/api/bootstrap' })).json();
    expect(after.app.appName).toBe(before.app.appName);
    expect(after.app.ui.appFont ?? null).toBe(before.app.ui.appFont ?? null);
  });
});
