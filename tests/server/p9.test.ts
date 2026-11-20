import { randomUUID } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupDir, importOne, startServer, tempDir, type TestServer } from './helpers.ts';
import type { Photo } from '../../src/shared/types.ts';

const CLONE_COUNT = 3000;

async function timeInject(server: TestServer, url: string): Promise<number> {
  const started = performance.now();
  const res = await server.app.inject({ method: 'GET', url });
  const elapsed = performance.now() - started;
  expect(res.statusCode, `${url} 返回 ${res.statusCode}`).toBe(200);
  return elapsed;
}

async function medianOf(server: TestServer, url: string, rounds = 3): Promise<number> {
  const values: number[] = [];
  for (let i = 0; i < rounds; i += 1) values.push(await timeInject(server, url));
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length / 2)] ?? Infinity;
}

describe('P9 跨模块引用 / 性能 / 本地资源', () => {
  let dataDir: string;
  let server: TestServer;
  let seedPhotos: Photo[] = [];

  beforeAll(async () => {
    dataDir = await tempDir('memory-p9-');
    server = await startServer(dataDir);

    // 预置 3000 张照片（共用少量真实文件），供首页 / 列表 / 日历 / 影集压测。
    const base = await importOne(server.app, 'perf-base.jpg', '#6b7f8c');
    seedPhotos = [base as Photo];
    const baseTime = Date.now() - 86_400_000;
    await server.store.update(['photos'], (draft) => {
      for (let i = 0; i < CLONE_COUNT; i += 1) {
        const year = 2023 + (i % 3);
        const month = (Math.floor(i / 3) % 12) + 1;
        const day = (i % 28) + 1;
        const pad = (n: number) => String(n).padStart(2, '0');
        const clone: Photo = {
          ...(base as Photo),
          id: randomUUID(),
          originalName: `perf-${String(i).padStart(4, '0')}.jpg`,
          takenAt: `${year}-${pad(month)}-${pad(day)}T${pad(i % 24)}:${pad((i * 7) % 60)}:00`,
          importedAt: new Date(baseTime - i * 1000).toISOString(),
          hash: `${(base as Photo).hash}-clone-${i}`,
          deletedAt: null,
        };
        draft.photos.push(clone);
        seedPhotos.push(clone);
      }
    });
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  it('同一张照片被影集 / 展厅 / 随心贴 / 足迹引用：取消删除保留，确认删除后四处无破图', async () => {
    const photo = (await importOne(server.app, 'four-places.jpg', '#7a5f4a')) as Photo;

    const album = (
      await server.app.inject({
        method: 'POST',
        url: '/api/albums',
        payload: { title: '四处引用', photoIds: [photo.id], stylePreset: 'editorial' },
      })
    ).json();
    expect(album.coverPhotoId).toBe(photo.id);

    const exhibitionRes = await server.app.inject({
      method: 'PATCH',
      url: '/api/exhibitions/main',
      payload: {
        items: [{ photoId: photo.id, x: 0.35, y: 0.4, scale: 0.24, frame: 'wood', label: '同一张照片' }],
      },
    });
    expect(exhibitionRes.statusCode).toBe(200);

    const wallRes = await server.app.inject({
      method: 'PUT',
      url: '/api/wall',
      payload: {
        items: [
          {
            type: 'polaroid',
            photoId: photo.id,
            caption: '同一张照片',
            x: 0.3,
            y: 0.35,
            scale: 1,
            rotation: -2,
            zIndex: 1,
          },
        ],
      },
    });
    expect(wallRes.statusCode).toBe(200);

    const location = (
      await server.app.inject({
        method: 'POST',
        url: '/api/locations',
        payload: { cityName: '青岛', cityCode: 'CN-QINGDAO', lng: 120.3826, lat: 36.0671, visit: '2025-08-01' },
      })
    ).json();
    const patched = await server.app.inject({
      method: 'PATCH',
      url: `/api/locations/${location.id}`,
      payload: { photoIds: [photo.id] },
    });
    expect(patched.statusCode).toBe(200);

    const refs = (await server.app.inject({ method: 'GET', url: `/api/photos/${photo.id}/refs` })).json();
    expect(refs.count).toBe(4);
    expect(refs.refs.map((r: { module: string }) => r.module).sort()).toEqual([
      'album',
      'exhibition',
      'location',
      'wall',
    ]);
    const labels = refs.refs.map((r: { label: string }) => r.label).join('|');
    expect(labels).toContain('影集 · 四处引用');
    expect(labels).toContain('展厅 · 一号展厅');
    expect(labels).toContain('随心贴');
    expect(labels).toContain('足迹 · 青岛');

    // 取消删除：照片与四处引用都还在
    const denied = await server.app.inject({ method: 'DELETE', url: `/api/photos/${photo.id}` });
    expect(denied.statusCode).toBe(409);
    expect(denied.json().error.code).toBe('PHOTO_IN_USE');
    expect(denied.json().error.refs).toHaveLength(4);
    expect((await server.app.inject({ method: 'GET', url: `/api/photos/${photo.id}` })).statusCode).toBe(200);
    const refsAfterCancel = (await server.app.inject({ method: 'GET', url: `/api/photos/${photo.id}/refs` })).json();
    expect(refsAfterCancel.count).toBe(4);

    // 确认删除：四处引用被清理
    const forced = await server.app.inject({ method: 'DELETE', url: `/api/photos/${photo.id}?force=1` });
    expect(forced.statusCode).toBe(200);
    expect(forced.json().removed).toBe(4);
    expect(forced.json().affectedModules.sort()).toEqual(['影集', '展厅', '随心贴', '足迹'].sort());

    const albumAfter = (await server.app.inject({ method: 'GET', url: `/api/albums/${album.id}` })).json();
    expect(albumAfter.album.photoIds).toEqual([]);
    expect(albumAfter.album.coverPhotoId).toBeNull();
    expect(
      albumAfter.pages.every((page: { blocks: { photoId: string }[] }) =>
        page.blocks.every((block) => block.photoId !== photo.id),
      ),
    ).toBe(true);

    const exhibition = (await server.app.inject({ method: 'GET', url: '/api/exhibitions/main' })).json();
    expect(exhibition.items).toHaveLength(0);
    const wall = (await server.app.inject({ method: 'GET', url: '/api/wall' })).json();
    expect(wall.wall.items).toHaveLength(0);
    const locations = (await server.app.inject({ method: 'GET', url: '/api/locations' })).json();
    expect(locations.locations.find((l: { id: string }) => l.id === location.id).photoIds).toEqual([]);

    // 无破图：图片接口 404，照片详情 404，日历 / 首页不再出现
    expect((await server.app.inject({ method: 'GET', url: `/media/thumb/${photo.id}/240` })).statusCode).toBe(404);
    expect((await server.app.inject({ method: 'GET', url: `/api/photos/${photo.id}` })).statusCode).toBe(404);
    const month = (
      await server.app.inject({ method: 'GET', url: `/api/calendar?month=${photo.takenAt.slice(0, 7)}` })
    ).json();
    expect(
      month.days.every((day: { photoIds: string[] }) => !day.photoIds.includes(photo.id)),
    ).toBe(true);
    const home = (await server.app.inject({ method: 'GET', url: '/api/home' })).json();
    expect(home.recentPhotos.some((p: { id: string }) => p.id === photo.id)).toBe(false);
    const photos = (await server.app.inject({ method: 'GET', url: '/api/photos' })).json();
    expect(photos.items.some((p: { id: string }) => p.id === photo.id)).toBe(false);
  });

  it('删除随笔会清掉随心贴便签与足迹引用；删除影集不影响照片数量', async () => {
    const photoA = await importOne(server.app, 'album-keep-a.jpg', '#557a6a');
    const photoB = await importOne(server.app, 'album-keep-b.jpg', '#7a6a55');

    const note = (
      await server.app.inject({
        method: 'POST',
        url: '/api/notes',
        payload: { text: '会被贴到墙上的一条', photoIds: [photoA.id] },
      })
    ).json();

    const wallRes = await server.app.inject({
      method: 'PUT',
      url: '/api/wall',
      payload: {
        wallpaper: 'dusk',
        items: [
          {
            type: 'note',
            noteId: note.id,
            paperColor: 'rose',
            x: 0.4,
            y: 0.3,
            scale: 1,
            rotation: 3,
            zIndex: 2,
          },
        ],
      },
    });
    expect(wallRes.statusCode).toBe(200);

    const location = (
      await server.app.inject({
        method: 'POST',
        url: '/api/locations',
        payload: { cityName: '上海', cityCode: 'CN-SHANGHAI', lng: 121.4737, lat: 31.2304, visit: '2025-04-12' },
      })
    ).json();
    await server.app.inject({
      method: 'PATCH',
      url: `/api/locations/${location.id}`,
      payload: { noteIds: [note.id], photoIds: [photoA.id] },
    });

    const beforeDelete = (await server.app.inject({ method: 'GET', url: '/api/photos' })).json();

    const removed = await server.app.inject({ method: 'DELETE', url: `/api/notes/${note.id}` });
    expect(removed.statusCode).toBe(200);
    expect((await server.app.inject({ method: 'GET', url: `/api/notes/${note.id}` })).statusCode).toBe(404);

    const wall = (await server.app.inject({ method: 'GET', url: '/api/wall' })).json();
    expect(wall.wall.items).toHaveLength(0);
    const locations = (await server.app.inject({ method: 'GET', url: '/api/locations' })).json();
    const shanghai = locations.locations.find((l: { id: string }) => l.id === location.id);
    expect(shanghai.noteIds).toEqual([]);
    expect(shanghai.photoIds).toEqual([photoA.id]);

    const album = (
      await server.app.inject({
        method: 'POST',
        url: '/api/albums',
        payload: { title: '只删册子', photoIds: [photoA.id, photoB.id], stylePreset: 'gallery' },
      })
    ).json();
    const deleted = await server.app.inject({ method: 'DELETE', url: `/api/albums/${album.id}` });
    expect(deleted.statusCode).toBe(200);
    expect((await server.app.inject({ method: 'GET', url: `/api/albums/${album.id}` })).statusCode).toBe(404);

    const afterDelete = (await server.app.inject({ method: 'GET', url: '/api/photos' })).json();
    expect(afterDelete.total).toBe(beforeDelete.total);
    expect(afterDelete.items.some((p: { id: string }) => p.id === photoA.id)).toBe(true);
    expect(afterDelete.items.some((p: { id: string }) => p.id === photoB.id)).toBe(true);
  });

  it('3000 张照片下首页摘要、首屏列表、日历与足迹接口在预算内', async () => {
    // 预热一次，避免把首次 JIT / 反序列化算进预算
    await timeInject(server, '/api/home');
    await timeInject(server, '/api/photos?limit=60');

    const total = (await server.app.inject({ method: 'GET', url: '/api/photos?limit=1' })).json().total;
    expect(total).toBeGreaterThanOrEqual(CLONE_COUNT);

    const homeMs = await medianOf(server, '/api/home');
    expect(homeMs, `首页摘要 ${homeMs.toFixed(0)}ms`).toBeLessThan(300);

    const photosMs = await medianOf(server, '/api/photos?offset=0&limit=60');
    expect(photosMs, `首屏 60 张 ${photosMs.toFixed(0)}ms`).toBeLessThan(1000);

    const calendarMs = await medianOf(server, '/api/calendar?month=2024-06');
    expect(calendarMs, `日历月视图 ${calendarMs.toFixed(0)}ms`).toBeLessThan(1000);
    const calendarDays = (
      await server.app.inject({ method: 'GET', url: '/api/calendar?month=2024-06' })
    ).json().days as unknown[];
    expect(calendarDays.length, '压测月份应当有照片').toBeGreaterThan(0);

    const locationsMs = await medianOf(server, '/api/locations');
    expect(locationsMs, `足迹接口 ${locationsMs.toFixed(0)}ms`).toBeLessThan(300);

    const ids = seedPhotos.slice(0, 120).map((p) => p.id).join(',');
    const batchMs = await medianOf(server, `/api/photos?ids=${encodeURIComponent(ids)}`);
    expect(batchMs, `批量取 120 张 ${batchMs.toFixed(0)}ms`).toBeLessThan(800);

    const home = (await server.app.inject({ method: 'GET', url: '/api/home' })).json();
    expect(home.recentPhotos.length).toBeLessThanOrEqual(12);
    expect(home.counts.photos).toBeGreaterThanOrEqual(CLONE_COUNT);
  });

  it('3000 页影集详情能正常生成，页序完整且删除影集不动照片', async () => {
    const photoIds = seedPhotos.map((p) => p.id);
    const created = await server.app.inject({
      method: 'POST',
      url: '/api/albums',
      payload: { title: '三千张的册子', photoIds, stylePreset: 'editorial' },
    });
    expect(created.statusCode).toBe(201);
    const album = created.json();
    expect(album.photoIds).toHaveLength(photoIds.length);

    const started = performance.now();
    const detail = await server.app.inject({ method: 'GET', url: `/api/albums/${album.id}` });
    const elapsed = performance.now() - started;
    expect(detail.statusCode).toBe(200);
    const body = detail.json();
    expect(body.pages).toHaveLength(photoIds.length + 1);
    expect(body.pages[0].kind).toBe('cover');
    const photoPageBlocks = body.pages
      .slice(1)
      .flatMap((page: { blocks: { photoId: string }[] }) => page.blocks.map((block) => block.photoId));
    expect(photoPageBlocks).toHaveLength(photoIds.length);
    expect(new Set(photoPageBlocks).size).toBe(photoIds.length);
    const coverBlocks = body.pages[0].blocks.map((block: { photoId: string }) => block.photoId);
    expect(coverBlocks).toEqual([album.coverPhotoId]);
    expect(elapsed, `3000 页影集详情 ${elapsed.toFixed(0)}ms`).toBeLessThan(2000);

    const before = (await server.app.inject({ method: 'GET', url: '/api/photos?limit=1' })).json().total;
    const removed = await server.app.inject({ method: 'DELETE', url: `/api/albums/${album.id}` });
    expect(removed.statusCode).toBe(200);
    const after = (await server.app.inject({ method: 'GET', url: '/api/photos?limit=1' })).json().total;
    expect(after).toBe(before);
  });
});

describe('P9 离线资源', () => {
  it('字体、地图与城市库都在本地且内容结构正确', async () => {
    const base = process.cwd();
    for (const rel of ['public/fonts/NotoSerifSC-Regular.otf', 'public/fonts/NotoSansSC-Regular.otf']) {
      const info = await stat(path.join(base, ...rel.split('/')));
      expect(info.size, `${rel} 过小`).toBeGreaterThan(100_000);
    }

    const world = JSON.parse(await readFile(path.join(base, 'public/geo/world-110m.json'), 'utf8'));
    expect(world.type).toBe('Topology');
    expect(Object.keys(world.objects)).toEqual(expect.arrayContaining(['countries', 'land']));

    const china = JSON.parse(await readFile(path.join(base, 'public/geo/china-provinces.json'), 'utf8'));
    expect(china.type).toBe('FeatureCollection');
    expect(china.features.length).toBeGreaterThanOrEqual(34);
    // 省界只包含真正的省级单位，南海诸岛小图拆到独立文件，避免混进省市边界几何。
    expect(
      china.features.every(
        (f: { properties?: { name?: unknown; adcode?: unknown } }) =>
          typeof f.properties?.name === 'string' && f.properties?.adcode !== '100000_JD',
      ),
    ).toBe(true);

    const southSea = JSON.parse(await readFile(path.join(base, 'public/geo/china-south-sea.json'), 'utf8'));
    expect(southSea.type).toBe('FeatureCollection');
    const kinds = southSea.features.map((feature: { properties: { kind: string } }) => feature.properties.kind);
    expect(kinds).toEqual(expect.arrayContaining(['islands', 'maritime-boundary']));
    const maritime = southSea.features.find(
      (feature: { properties: { kind: string } }) => feature.properties.kind === 'maritime-boundary',
    );
    expect(maritime.properties.adcode).toBe('100000_JD');
    expect(maritime.geometry.coordinates.length).toBeGreaterThanOrEqual(9);

    const cities = JSON.parse(await readFile(path.join(base, 'public/cities/cities.json'), 'utf8'));
    expect(Array.isArray(cities)).toBe(true);
    expect(cities.length).toBeGreaterThanOrEqual(250);
  });

  it('前端源码与入口 HTML 不含外部 http(s) 地址', async () => {
    const base = process.cwd();
    const html = await readFile(path.join(base, 'index.html'), 'utf8');
    expect(html).not.toMatch(/(src|href)\s*=\s*["']https?:/i);

    const dirs = ['src/client', 'src/shared'];
    const offenders: string[] = [];
    const walk = async (dir: string): Promise<void> => {
      const entries = await readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          await walk(full);
        } else if (/\.(ts|tsx|css)$/.test(entry.name)) {
          const text = await readFile(full, 'utf8');
          for (const match of text.matchAll(/https?:\/\/[^\s"'`)<>\\)]+/g)) {
            if (match[0].startsWith('https://www.w3.org/')) continue;
            offenders.push(`${path.relative(base, full)}: ${match[0]}`);
          }
        }
      }
    };
    for (const dir of dirs) await walk(path.join(base, ...dir.split('/')));
    expect(offenders).toEqual([]);
  });
});
