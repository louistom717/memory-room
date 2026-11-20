import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import {
  cleanupDir,
  makeJpeg,
  makeJpegWithGps,
  startServer,
  tempDir,
  uploadPhotos,
  waitJob,
  type TestServer,
} from './helpers.ts';

describe('导入照片后点亮足迹城市', () => {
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

  const upload = async (files: { filename: string; data: Buffer }[]) => {
    const { jobId } = await uploadPhotos(
      server.app,
      files.map((file) => ({ ...file, contentType: 'image/jpeg' })),
    );
    return waitJob(server.app, jobId);
  };

  const apply = (cities: { cityCode: string; photoIds: string[] }[]) =>
    server.app.inject({ method: 'POST', url: '/api/locations/from-import', payload: { cities } });

  const listLocations = async () =>
    (await server.app.inject({ method: 'GET', url: '/api/locations' })).json() as {
      locations: {
        id: string;
        cityCode: string;
        cityName: string;
        visits: string[];
        photoIds: string[];
        lit: boolean;
        color?: string | null;
      }[];
    };

  const readPhotos = async () =>
    (await server.app.inject({ method: 'GET', url: '/api/photos' })).json() as {
      items: { id: string; takenAt: string }[];
    };

  it('整批没有 GPS 时给出无位置信息的统计，且不写足迹', async () => {
    const job = await upload([{ filename: 'no-gps.jpg', data: await makeJpeg() }]);

    expect(job.status).toBe('done');
    expect(job.imported).toBe(1);
    expect(job.locatedPhotos).toBe(0);
    expect(job.unlocatedPhotos).toBe(1);
    expect(job.unmatchedPhotos).toBe(0);
    expect(job.locationSuggestions).toEqual([]);

    // 没点确认，足迹保持为空
    expect((await listLocations()).locations).toHaveLength(0);
  });

  it('识别到边界城市后，确认才写入：点亮、挂照片、到访日期取拍摄日期', async () => {
    const job = await upload([{ filename: 'pingyao.jpg', data: await makeJpegWithGps(37.1892, 112.175) }]);

    expect(job.locatedPhotos).toBe(1);
    expect(job.locationSuggestions).toHaveLength(1);
    const suggestion = job.locationSuggestions[0];
    expect(suggestion.cityCode).toBe('CN-PINGYAO');
    expect(suggestion.match).toBe('boundary');
    expect(suggestion.photoCount).toBe(1);

    // 识别结果本身不落盘
    expect((await listLocations()).locations).toHaveLength(0);

    const photo = (await readPhotos()).items[0];
    const res = await apply([{ cityCode: 'CN-PINGYAO', photoIds: [photo.id] }]);
    expect(res.statusCode).toBe(200);
    expect(res.json().created).toBe(1);

    const location = (await listLocations()).locations[0];
    expect(location.cityCode).toBe('CN-PINGYAO');
    expect(location.cityName).toBe('平遥');
    expect(location.lit).toBe(true);
    expect(location.photoIds).toEqual([photo.id]);
    expect(location.visits).toEqual([photo.takenAt.slice(0, 10)]);
  });

  it('有坐标但城市库覆盖不到时计入 unmatched，不猜城市', async () => {
    const job = await upload([{ filename: 'ocean.jpg', data: await makeJpegWithGps(-30, -140) }]);

    expect(job.locatedPhotos).toBe(0);
    expect(job.unmatchedPhotos).toBe(1);
    expect(job.locationSuggestions).toEqual([]);
  });

  it('同一批里同城多张合并成一条建议，确认后挂上全部照片', async () => {
    const job = await upload([
      { filename: 'p1.jpg', data: await makeJpegWithGps(37.1892, 112.175, '#8a6f5a') },
      { filename: 'p2.jpg', data: await makeJpegWithGps(37.1893, 112.176, '#6f5a8a') },
    ]);

    expect(job.locationSuggestions).toHaveLength(1);
    expect(job.locationSuggestions[0].photoCount).toBe(2);

    const photos = (await readPhotos()).items;
    await apply([{ cityCode: 'CN-PINGYAO', photoIds: photos.map((photo) => photo.id) }]);

    const location = (await listLocations()).locations[0];
    expect(location.photoIds).toHaveLength(2);
  });

  it('重复确认同一城市不会新建记录，到访日期与照片都去重', async () => {
    await upload([{ filename: 'p.jpg', data: await makeJpegWithGps(37.1892, 112.175) }]);
    const photo = (await readPhotos()).items[0];

    const first = await apply([{ cityCode: 'CN-PINGYAO', photoIds: [photo.id] }]);
    expect(first.json().created).toBe(1);

    const second = await apply([{ cityCode: 'CN-PINGYAO', photoIds: [photo.id] }]);
    expect(second.json().created).toBe(0);
    expect(second.json().updated).toBe(1);

    const locations = (await listLocations()).locations;
    expect(locations).toHaveLength(1);
    expect(locations[0].visits).toEqual([photo.takenAt.slice(0, 10)]);
    expect(locations[0].photoIds).toEqual([photo.id]);
  });

  it('已点亮且有自定义颜色的城市，再次点亮保留单城颜色', async () => {
    await upload([{ filename: 'first.jpg', data: await makeJpegWithGps(37.1892, 112.175) }]);
    const first = (await readPhotos()).items[0];
    await apply([{ cityCode: 'CN-PINGYAO', photoIds: [first.id] }]);

    const location = (await listLocations()).locations[0];
    const patched = await server.app.inject({
      method: 'PATCH',
      url: `/api/locations/${location.id}`,
      payload: { color: '#3366ff' },
    });
    expect(patched.statusCode).toBe(200);

    await upload([{ filename: 'second.jpg', data: await makeJpegWithGps(37.1894, 112.177, '#5a8a6f') }]);
    const second = (await readPhotos()).items.find((photo) => photo.id !== first.id)!;
    const res = await apply([{ cityCode: 'CN-PINGYAO', photoIds: [second.id] }]);
    expect(res.json().updated).toBe(1);

    const updated = (await listLocations()).locations[0];
    expect(updated.color).toBe('#3366ff');
    expect(updated.photoIds).toHaveLength(2);
    expect(updated.visits).toEqual([first.takenAt.slice(0, 10)]);
  });

  it('参数不合法时拒绝写入', async () => {
    await upload([{ filename: 'p.jpg', data: await makeJpegWithGps(37.1892, 112.175) }]);
    const photo = (await readPhotos()).items[0];

    expect((await apply([])).statusCode).toBe(400);
    expect((await apply([{ cityCode: 'CN-NOT-EXIST', photoIds: [photo.id] }])).statusCode).toBe(400);
    expect((await apply([{ cityCode: 'CN-PINGYAO', photoIds: ['missing-photo'] }])).statusCode).toBe(400);
    expect((await apply([{ cityCode: 'CN-PINGYAO', photoIds: [] }])).statusCode).toBe(400);
    expect(
      (
        await apply([
          { cityCode: 'CN-PINGYAO', photoIds: [photo.id] },
          { cityCode: 'CN-PINGYAO', photoIds: [photo.id] },
        ])
      ).statusCode,
    ).toBe(400);

    expect((await listLocations()).locations).toHaveLength(0);
  });
});
