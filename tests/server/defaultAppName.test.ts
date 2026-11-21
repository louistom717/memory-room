import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupDir, startServer, tempDir, type TestServer } from './helpers.ts';
import { DEFAULT_APP_NAME } from '../../src/shared/appDefaults.ts';

describe('应用默认名：新用户用默认值，自定义名不被覆盖', () => {
  let dataDir: string;
  let server: TestServer;

  beforeAll(async () => {
    dataDir = await tempDir('memory-default-name-');
    server = await startServer(dataDir);
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  it('新数据目录首次打开时是应用默认名', async () => {
    expect(DEFAULT_APP_NAME).toBe('我的影像室');
    const bootstrap = (await server.app.inject({ method: 'GET', url: '/api/bootstrap' })).json();
    expect(bootstrap.app.appName).toBe(DEFAULT_APP_NAME);
  });

  it('重命名后重启仍保留用户自己的名字', async () => {
    const res = await server.app.inject({
      method: 'PATCH',
      url: '/api/app',
      payload: { appName: 'LouisTom' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().app.appName).toBe('LouisTom');

    await server.close();
    server = await startServer(dataDir);

    const bootstrap = (await server.app.inject({ method: 'GET', url: '/api/bootstrap' })).json();
    expect(bootstrap.app.appName).toBe('LouisTom');
  });
});
