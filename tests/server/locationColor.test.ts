import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { cleanupDir, startServer, tempDir, type TestServer } from './helpers.ts';

describe('足迹：单城自定义颜色', () => {
  let dataDir: string;
  let server: TestServer;

  beforeEach(async () => {
    dataDir = await tempDir();
    server = await startServer(dataDir);
  });

  afterEach(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  const createCity = async (cityName: string) => {
    const res = await server.app.inject({
      method: 'POST',
      url: '/api/locations',
      payload: { cityName, lng: 120.155, lat: 30.274, visit: '2026-01-02' },
    });
    expect(res.statusCode).toBe(201);
    return res.json() as { id: string; color?: string | null };
  };

  const readLocations = async () =>
    JSON.parse(await readFile(path.join(dataDir, 'library/locations.json'), 'utf8')) as {
      locations: { id: string; color?: string | null }[];
    };

  const patchColor = (id: string, color: unknown) =>
    server.app.inject({ method: 'PATCH', url: `/api/locations/${id}`, payload: { color } });

  it('保存合法 #rrggbb：统一小写写入 locations.json，重启后仍在', async () => {
    const city = await createCity('杭州');
    const res = await patchColor(city.id, '#A1B2C3');
    expect(res.statusCode).toBe(200);
    expect(res.json().color).toBe('#a1b2c3');

    const file = await readLocations();
    expect(file.locations.find((item) => item.id === city.id)?.color).toBe('#a1b2c3');

    await server.close();
    server = await startServer(dataDir);
    const list = (await server.app.inject({ method: 'GET', url: '/api/locations' })).json();
    expect(list.locations.find((item: { id: string }) => item.id === city.id).color).toBe('#a1b2c3');
  });

  it('非法颜色一律拒绝且不落盘，已有颜色保持不变', async () => {
    const city = await createCity('杭州');
    expect((await patchColor(city.id, '#123456')).statusCode).toBe(200);

    for (const invalid of ['red', '#fff', '#12345', '#1234567', '#gggggg', '  ', '', 123, true, {}]) {
      const res = await patchColor(city.id, invalid);
      expect(res.statusCode).toBe(400);
    }

    const file = await readLocations();
    expect(file.locations.find((item) => item.id === city.id)?.color).toBe('#123456');
  });

  it('color: null 清除单城颜色，恢复跟随全局；其他城市不受影响', async () => {
    const hangzhou = await createCity('杭州');
    const suzhou = await createCity('苏州');
    await patchColor(hangzhou.id, '#112233');
    await patchColor(suzhou.id, '#445566');

    const cleared = await patchColor(hangzhou.id, null);
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json().color).toBeNull();

    const file = await readLocations();
    expect(file.locations.find((item) => item.id === hangzhou.id)?.color).toBeNull();
    expect(file.locations.find((item) => item.id === suzhou.id)?.color).toBe('#445566');
  });

  it('新建城市没有自定义颜色，GET 返回 null/缺省，客户端按全局处理', async () => {
    const city = await createCity('南京');
    expect(city.color ?? null).toBeNull();
    const file = await readLocations();
    expect(file.locations.find((item) => item.id === city.id)?.color ?? null).toBeNull();
  });
});
