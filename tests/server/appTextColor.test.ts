import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupDir, startServer, tempDir, type TestServer } from './helpers.ts';
import { APP_TEXT_COLOR_PRESETS } from '../../src/shared/appTextColor.ts';

describe('界面文字颜色：持久化与校验', () => {
  let dataDir: string;
  let server: TestServer;

  beforeAll(async () => {
    dataDir = await tempDir('memory-app-text-color-');
    server = await startServer(dataDir);
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  it('新用户默认不覆盖文字颜色', async () => {
    const bootstrap = (await server.app.inject({ method: 'GET', url: '/api/bootstrap' })).json();
    expect(bootstrap.app.ui.appTextColor ?? null).toBeNull();
  });

  it('保存后立即返回，重启后仍生效', async () => {
    const res = await server.app.inject({
      method: 'PATCH',
      url: '/api/app',
      payload: { appTextColor: '#3B6EA5' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().app.ui.appTextColor).toBe('#3b6ea5');

    await server.close();
    server = await startServer(dataDir);

    const bootstrap = (await server.app.inject({ method: 'GET', url: '/api/bootstrap' })).json();
    expect(bootstrap.app.ui.appTextColor).toBe('#3b6ea5');
  });

  it('非法颜色返回 400 且不改动旧值，恢复默认会清空', async () => {
    const bad = await server.app.inject({
      method: 'PATCH',
      url: '/api/app',
      payload: { appTextColor: 'not-a-color' },
    });
    expect(bad.statusCode).toBe(400);

    const still = (await server.app.inject({ method: 'GET', url: '/api/bootstrap' })).json();
    expect(still.app.ui.appTextColor).toBe('#3b6ea5');

    const cleared = await server.app.inject({
      method: 'PATCH',
      url: '/api/app',
      payload: { appTextColor: null },
    });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json().app.ui.appTextColor).toBeNull();
  });

  it('两套深色预设都能保存，重启后保持', async () => {
    for (const preset of APP_TEXT_COLOR_PRESETS) {
      const res = await server.app.inject({
        method: 'PATCH',
        url: '/api/app',
        payload: { appTextColor: preset.color },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().app.ui.appTextColor).toBe(preset.color);
    }

    await server.close();
    server = await startServer(dataDir);
    const bootstrap = (await server.app.inject({ method: 'GET', url: '/api/bootstrap' })).json();
    expect(bootstrap.app.ui.appTextColor).toBe(APP_TEXT_COLOR_PRESETS.at(-1)!.color);
  });
});
