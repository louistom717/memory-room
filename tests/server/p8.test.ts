import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanupDir, importOne, startServer, tempDir, type TestServer } from './helpers.ts';

describe('P8 足迹地图', () => {
  let dataDir: string;
  let server: TestServer;

  beforeEach(async () => {
    dataDir = await tempDir('memory-p8-');
    server = await startServer(dataDir);
  });

  afterEach(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  it('点亮城市后写入到访日期；同一城市再次点亮只补日期，不重复建城', async () => {
    const created = await server.app.inject({
      method: 'POST',
      url: '/api/locations',
      payload: {
        cityName: '青岛',
        countryName: '中国',
        cityCode: 'CN-QINGDAO',
        lng: 120.3826,
        lat: 36.0671,
        visit: '2025-08-01',
      },
    });
    expect(created.statusCode).toBe(201);
    const location = created.json();
    expect(location.lit).toBe(true);
    expect(location.visits).toEqual(['2025-08-01']);
    expect(location.photoIds).toEqual([]);
    expect(location.noteIds).toEqual([]);

    const again = await server.app.inject({
      method: 'POST',
      url: '/api/locations',
      payload: {
        cityName: '青岛',
        countryName: '中国',
        cityCode: 'CN-QINGDAO',
        lng: 120.3826,
        lat: 36.0671,
        visit: '2026-05-02',
      },
    });
    expect(again.statusCode).toBe(200);
    expect(again.json().id).toBe(location.id);
    expect(again.json().visits).toEqual(['2025-08-01', '2026-05-02']);

    const list = (await server.app.inject({ method: 'GET', url: '/api/locations' })).json();
    expect(list.locations).toHaveLength(1);

    const home = (await server.app.inject({ method: 'GET', url: '/api/home' })).json();
    expect(home.footprint.litCount).toBe(1);
    expect(home.footprint.lastCity).toBe('青岛');
    expect(home.counts.cities).toBe(1);
  });

  it('非法经纬度、日期与未知照片/随笔一律 400，且不写坏已有足迹', async () => {
    const location = (
      await server.app.inject({
        method: 'POST',
        url: '/api/locations',
        payload: {
          cityName: '京都',
          countryName: '日本',
          cityCode: 'JP-KYOTO',
          lng: 135.7681,
          lat: 35.0116,
          visit: '2025-04-03',
        },
      })
    ).json();

    const badLng = await server.app.inject({
      method: 'POST',
      url: '/api/locations',
      payload: { cityName: '错城', lng: 999, lat: 0 },
    });
    expect(badLng.statusCode).toBe(400);

    const badLat = await server.app.inject({
      method: 'POST',
      url: '/api/locations',
      payload: { cityName: '错城', lng: 100, lat: -100 },
    });
    expect(badLat.statusCode).toBe(400);

    const badVisit = await server.app.inject({
      method: 'POST',
      url: '/api/locations',
      payload: { cityName: '错城', lng: 100, lat: 30, visit: '2025/01/01' },
    });
    expect(badVisit.statusCode).toBe(400);

    const badPhoto = await server.app.inject({
      method: 'PATCH',
      url: `/api/locations/${location.id}`,
      payload: { photoIds: ['missing-photo'] },
    });
    expect(badPhoto.statusCode).toBe(400);
    expect(badPhoto.json().error.code).toBe('BAD_REQUEST');

    const badNote = await server.app.inject({
      method: 'PATCH',
      url: `/api/locations/${location.id}`,
      payload: { noteIds: ['missing-note'] },
    });
    expect(badNote.statusCode).toBe(400);

    const badVisits = await server.app.inject({
      method: 'PATCH',
      url: `/api/locations/${location.id}`,
      payload: { visits: ['2025-04-03', 'not-a-date'] },
    });
    expect(badVisits.statusCode).toBe(400);

    const emptyVisits = await server.app.inject({
      method: 'PATCH',
      url: `/api/locations/${location.id}`,
      payload: { visits: [] },
    });
    expect(emptyVisits.statusCode).toBe(400);

    const missing = await server.app.inject({
      method: 'PATCH',
      url: '/api/locations/not-exist',
      payload: { visits: ['2025-01-01'] },
    });
    expect(missing.statusCode).toBe(404);

    const after = (await server.app.inject({ method: 'GET', url: '/api/locations' })).json();
    expect(after.locations).toHaveLength(1);
    expect(after.locations[0].visits).toEqual(['2025-04-03']);
    expect(after.locations[0].photoIds).toEqual([]);
    expect(after.locations[0].noteIds).toEqual([]);
  });

  it('城市可关联照片与随笔，删除照片后引用被级联清理', async () => {
    const photo = await importOne(server.app, 'kyoto.jpg', '#556644');
    const note = (
      await server.app.inject({
        method: 'POST',
        url: '/api/notes',
        payload: { text: '鸭川边的黄昏', photoIds: [photo.id], sourceModule: 'footprint' },
      })
    ).json();

    const location = (
      await server.app.inject({
        method: 'POST',
        url: '/api/locations',
        payload: {
          cityName: '京都',
          countryName: '日本',
          cityCode: 'JP-KYOTO',
          lng: 135.7681,
          lat: 35.0116,
          visit: '2025-04-03',
        },
      })
    ).json();

    const patched = await server.app.inject({
      method: 'PATCH',
      url: `/api/locations/${location.id}`,
      payload: { photoIds: [photo.id], noteIds: [note.id], visits: ['2025-04-03', '2024-11-20'] },
    });
    expect(patched.statusCode).toBe(200);
    expect(patched.json().photoIds).toEqual([photo.id]);
    expect(patched.json().noteIds).toEqual([note.id]);
    expect(patched.json().visits).toEqual(['2024-11-20', '2025-04-03']);

    const list = (await server.app.inject({ method: 'GET', url: '/api/locations' })).json();
    const listedNote = list.notes.find((item: { id: string }) => item.id === note.id);
    expect(listedNote?.text).toBe('鸭川边的黄昏');

    const forced = await server.app.inject({ method: 'DELETE', url: `/api/photos/${photo.id}?force=1` });
    expect(forced.statusCode).toBe(200);

    const after = (await server.app.inject({ method: 'GET', url: '/api/locations' })).json();
    const city = after.locations.find((item: { id: string }) => item.id === location.id);
    expect(city.photoIds).toEqual([]);
    expect(city.noteIds).toEqual([note.id]);
    expect(city.lit).toBe(true);
  });

  it('多处足迹按最近到访排布，重启后城市与关联数据仍在', async () => {
    const first = (
      await server.app.inject({
        method: 'POST',
        url: '/api/locations',
        payload: {
          cityName: '大理',
          countryName: '中国',
          cityCode: 'CN-DALI',
          lng: 100.2676,
          lat: 25.6065,
          visit: '2023-06-01',
        },
      })
    ).json();
    await server.app.inject({
      method: 'POST',
      url: '/api/locations',
      payload: {
        cityName: '巴黎',
        countryName: '法国',
        cityCode: 'FR-PARIS',
        lng: 2.3522,
        lat: 48.8566,
        visit: '2025-10-05',
      },
    });

    const home = (await server.app.inject({ method: 'GET', url: '/api/home' })).json();
    expect(home.footprint.litCount).toBe(2);
    expect(home.footprint.lastCity).toBe('巴黎');

    await server.app.inject({
      method: 'PATCH',
      url: `/api/locations/${first.id}`,
      payload: { visits: ['2023-06-01', '2026-02-14'] },
    });

    const updatedHome = (await server.app.inject({ method: 'GET', url: '/api/home' })).json();
    expect(updatedHome.footprint.lastCity).toBe('大理');

    await server.close();
    server = await startServer(dataDir);
    const list = (await server.app.inject({ method: 'GET', url: '/api/locations' })).json();
    expect(list.locations).toHaveLength(2);
    const dali = list.locations.find((item: { cityCode: string }) => item.cityCode === 'CN-DALI');
    expect(dali.visits).toEqual(['2023-06-01', '2026-02-14']);
    expect(dali.lit).toBe(true);
  });
});
