import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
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

  it('新用户默认 1.0 倍', async () => {
    const bootstrap = (await server.app.inject({ method: 'GET', url: '/api/bootstrap' })).json();
    expect(bootstrap.app.ui.appTextScale).toBe(1);
  });

  it('调整后立即生效，重启后仍保留', async () => {
    const res = await server.app.inject({
      method: 'PATCH',
      url: '/api/app',
      payload: { appTextScale: 1.5 },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().app.ui.appTextScale).toBe(1.5);

    await server.close();
    server = await startServer(dataDir);

    const bootstrap = (await server.app.inject({ method: 'GET', url: '/api/bootstrap' })).json();
    expect(bootstrap.app.ui.appTextScale).toBe(1.5);
  });

  it('越界值夹紧到 1.0–2.5，非数字返回 400 且不改旧值', async () => {
    const low = await server.app.inject({
      method: 'PATCH',
      url: '/api/app',
      payload: { appTextScale: 0.2 },
    });
    expect(low.statusCode).toBe(200);
    expect(low.json().app.ui.appTextScale).toBe(1);

    const high = await server.app.inject({
      method: 'PATCH',
      url: '/api/app',
      payload: { appTextScale: 9 },
    });
    expect(high.statusCode).toBe(200);
    expect(high.json().app.ui.appTextScale).toBe(2.5);

    const bad = await server.app.inject({
      method: 'PATCH',
      url: '/api/app',
      payload: { appTextScale: 'large' },
    });
    expect(bad.statusCode).toBe(400);

    const still = (await server.app.inject({ method: 'GET', url: '/api/bootstrap' })).json();
    expect(still.app.ui.appTextScale).toBe(2.5);
  });
});

describe('界面文字大小：旧百分比数据迁移', () => {
  let dataDir: string;
  let server: TestServer | null = null;

  afterEach(async () => {
    if (server) await server.close();
    server = null;
    await cleanupDir(dataDir);
  });

  it('读取旧版 115% 时换算为 2.3 倍并落盘', async () => {
    dataDir = await tempDir('memory-app-text-legacy-');
    server = await startServer(dataDir);
    await server.close();
    server = null;

    const file = path.join(dataDir, 'app.json');
    const raw = JSON.parse(readFileSync(file, 'utf8')) as {
      ui: { appTextScale?: number };
    };
    raw.ui.appTextScale = 115;
    writeFileSync(file, JSON.stringify(raw, null, 2), 'utf8');

    server = await startServer(dataDir);
    const bootstrap = (await server.app.inject({ method: 'GET', url: '/api/bootstrap' })).json();
    expect(bootstrap.app.ui.appTextScale).toBe(2.3);

    const saved = JSON.parse(readFileSync(file, 'utf8')) as { ui: { appTextScale: number } };
    expect(saved.ui.appTextScale).toBe(2.3);
  });

  it('旧版默认 50% 迁移为 1.0 倍，外观保持默认', async () => {
    dataDir = await tempDir('memory-app-text-legacy-');
    server = await startServer(dataDir);
    await server.close();
    server = null;

    const file = path.join(dataDir, 'app.json');
    const raw = JSON.parse(readFileSync(file, 'utf8')) as { ui: { appTextScale?: number } };
    raw.ui.appTextScale = 50;
    writeFileSync(file, JSON.stringify(raw, null, 2), 'utf8');

    server = await startServer(dataDir);
    const bootstrap = (await server.app.inject({ method: 'GET', url: '/api/bootstrap' })).json();
    expect(bootstrap.app.ui.appTextScale).toBe(1);

    const saved = JSON.parse(readFileSync(file, 'utf8')) as { ui: { appTextScale: number } };
    expect(saved.ui.appTextScale).toBe(1);
  });
});
