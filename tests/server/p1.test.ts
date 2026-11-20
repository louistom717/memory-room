import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFile, writeFile, access } from 'node:fs/promises';
import path from 'node:path';
import {
  cleanupDir,
  importOne,
  makeJpeg,
  startServer,
  tempDir,
  uploadPhotos,
  waitJob,
  type TestServer,
} from './helpers.ts';

describe('P1 地基：数据持久化 / 导入 / 首页', () => {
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

  it('首次启动会建好数据目录与全部 JSON 文件', async () => {
    for (const rel of [
      'app.json',
      'library/photos.json',
      'library/notes.json',
      'library/locations.json',
      'library/albums.json',
      'library/exhibitions.json',
      'library/wall.json',
      'library/calendar.json',
    ]) {
      await expect(access(path.join(dataDir, rel))).resolves.toBeUndefined();
    }
    const photos = JSON.parse(await readFile(path.join(dataDir, 'library/photos.json'), 'utf8'));
    expect(photos.photos).toEqual([]);
    expect(photos.version).toBe(1);
  });

  it('导入一张照片：落盘原图/三档缩略图、首页读真实数据', async () => {
    const before = await server.app.inject({ method: 'GET', url: '/api/home' });
    const beforeHome = before.json();
    expect(beforeHome.counts.photos).toBe(0);
    expect(beforeHome.recentPhotos).toEqual([]);
    expect(beforeHome.postcard).toBeNull();

    const photo = await importOne(server.app);
    expect(photo.width).toBe(800);
    expect(photo.height).toBe(600);
    expect(photo.hash.startsWith('sha256:')).toBe(true);

    await expect(access(path.join(dataDir, ...photo.originalPath.split('/')))).resolves.toBeUndefined();
    for (const size of ['240', '640', '1600']) {
      await expect(access(path.join(dataDir, ...photo.thumbs[size].split('/')))).resolves.toBeUndefined();
      const res = await server.app.inject({ method: 'GET', url: `/media/thumb/${photo.id}/${size}` });
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toContain('image/webp');
      expect(res.rawPayload.length).toBeGreaterThan(100);
    }

    const home = (await server.app.inject({ method: 'GET', url: '/api/home' })).json();
    expect(home.counts.photos).toBe(1);
    expect(home.recentPhotos).toHaveLength(1);
    expect(home.recentPhotos[0].id).toBe(photo.id);
    expect(home.postcard).toBeNull();
  });

  it('重复导入同一张照片会按 sha256 去重', async () => {
    const photo = await importOne(server.app);
    const data = await makeJpeg(800, 600, '#8a6f5a');

    const { jobId } = await uploadPhotos(server.app, [
      { filename: 'copy.jpg', contentType: 'image/jpeg', data },
    ]);
    const job = await waitJob(server.app, jobId);
    expect(job.status).toBe('done');
    expect(job.duplicates).toBe(1);
    expect(job.imported).toBe(0);

    const list = (await server.app.inject({ method: 'GET', url: '/api/photos' })).json();
    expect(list.total).toBe(1);
    expect(list.items[0].id).toBe(photo.id);
  });

  it('不支持的格式进入失败清单而不是静默跳过或整批失败', async () => {
    const good = await makeJpeg(640, 480, '#334455');
    const { jobId } = await uploadPhotos(server.app, [
      { filename: 'clip.mp4', contentType: 'video/mp4', data: Buffer.from('not a video') },
      { filename: 'good.jpg', contentType: 'image/jpeg', data: good },
    ]);
    const job = await waitJob(server.app, jobId);
    expect(job.status).toBe('done');
    expect(job.imported).toBe(1);
    expect(job.failures).toHaveLength(1);
    expect(job.failures[0].name).toBe('clip.mp4');
    expect(job.total).toBe(2);
    expect(job.done).toBe(2);
  });

  it('照片列表按拍摄时间倒序并支持分页', async () => {
    for (let i = 0; i < 3; i += 1) {
      const data = await makeJpeg(400 + i * 10, 300, ['#111111', '#222222', '#333333'][i]);
      const { jobId } = await uploadPhotos(server.app, [
        { filename: `p${i}.jpg`, contentType: 'image/jpeg', data },
      ]);
      await waitJob(server.app, jobId);
    }
    const all = (await server.app.inject({ method: 'GET', url: '/api/photos' })).json();
    expect(all.total).toBe(3);
    const page = (
      await server.app.inject({ method: 'GET', url: '/api/photos?offset=1&limit=1' })
    ).json();
    expect(page.items).toHaveLength(1);
    expect(page.hasMore).toBe(true);
    expect(page.items[0].id).toBe(all.items[1].id);
  });

  it('应用名重命名持久化，重启后仍在', async () => {
    const res = await server.app.inject({
      method: 'PATCH',
      url: '/api/app',
      payload: { appName: '海边小屋' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().app.appName).toBe('海边小屋');

    await server.close();
    server = await startServer(dataDir);

    const bootstrap = (await server.app.inject({ method: 'GET', url: '/api/bootstrap' })).json();
    expect(bootstrap.app.appName).toBe('海边小屋');
  });

  it('旧版遗留的足迹配色字段不影响启动，已存足迹、照片与随笔引用保持不丢', async () => {
    const photo = await importOne(server.app);
    const noteRes = await server.app.inject({
      method: 'POST',
      url: '/api/notes',
      payload: { text: '在杭州的第二天', photoIds: [photo.id], sourceModule: 'footprint' },
    });
    expect(noteRes.statusCode).toBe(201);
    const note = noteRes.json();

    const cityRes = await server.app.inject({
      method: 'POST',
      url: '/api/locations',
      payload: { cityName: '杭州', lng: 120.155, lat: 30.274, visit: '2026-01-02' },
    });
    expect(cityRes.statusCode).toBe(201);
    const city = cityRes.json();
    const patched = await server.app.inject({
      method: 'PATCH',
      url: `/api/locations/${city.id}`,
      payload: { photoIds: [photo.id], noteIds: [note.id] },
    });
    expect(patched.statusCode).toBe(200);

    // 模拟上一版数据：app.json 里只有两档 ui.footprintColors（缺少边界线）
    const appFile = path.join(dataDir, 'app.json');
    const app = JSON.parse(await readFile(appFile, 'utf8'));
    app.ui = { ...app.ui, footprintColors: { unlit: '#101010', lit: '#eeeeee' } };
    await writeFile(appFile, JSON.stringify(app), 'utf8');

    await server.close();
    server = await startServer(dataDir);

    const boot = (await server.app.inject({ method: 'GET', url: '/api/bootstrap' })).json();
    expect(boot.readOnly).toBe(false);
    const footprint = (await server.app.inject({ method: 'GET', url: '/api/locations' })).json();
    expect(footprint.locations).toHaveLength(1);
    expect(footprint.locations[0]).toMatchObject({
      cityName: '杭州',
      visits: ['2026-01-02'],
      photoIds: [photo.id],
      noteIds: [note.id],
    });
    expect(footprint.notes.some((n: { id: string }) => n.id === note.id)).toBe(true);
    const photos = (await server.app.inject({ method: 'GET', url: '/api/photos' })).json();
    expect(photos.items.some((p: { id: string }) => p.id === photo.id)).toBe(true);
  });

  it('足迹三档配色保存到 app.json，重启后仍在；缺色或非法颜色被拒绝', async () => {
    const missing = await server.app.inject({
      method: 'PATCH',
      url: '/api/app',
      payload: { footprintColors: { lit: '#ffffff', unlit: '#000000' } },
    });
    expect(missing.statusCode).toBe(400);

    const invalid = await server.app.inject({
      method: 'PATCH',
      url: '/api/app',
      payload: { footprintColors: { lit: 'red', unlit: '#000000', border: '#123456' } },
    });
    expect(invalid.statusCode).toBe(400);

    const saved = await server.app.inject({
      method: 'PATCH',
      url: '/api/app',
      payload: { footprintColors: { lit: '#ABCDEF', unlit: '#1A2B3C', border: '#FEDCBA' } },
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json().app.ui.footprintColors).toEqual({
      lit: '#abcdef',
      unlit: '#1a2b3c',
      border: '#fedcba',
    });

    // 只换一档颜色：另外两档保持原值，互不耦合。
    const changed = await server.app.inject({
      method: 'PATCH',
      url: '/api/app',
      payload: { footprintColors: { lit: '#112233', unlit: '#1a2b3c', border: '#fedcba' } },
    });
    expect(changed.statusCode).toBe(200);
    expect(changed.json().app.ui.footprintColors).toEqual({
      lit: '#112233',
      unlit: '#1a2b3c',
      border: '#fedcba',
    });

    await server.close();
    server = await startServer(dataDir);

    const boot = (await server.app.inject({ method: 'GET', url: '/api/bootstrap' })).json();
    expect(boot.readOnly).toBe(false);
    expect(boot.app.ui.footprintColors).toEqual({
      lit: '#112233',
      unlit: '#1a2b3c',
      border: '#fedcba',
    });
  });

  it('恰好保存旧默认三档时迁移到新默认并写回磁盘', async () => {
    const appFile = path.join(dataDir, 'app.json');
    // v1.99、灰绿与米色三套旧默认都要迁移到当前蓝色系默认值。
    const legacySets = [
      { lit: '#2f6f63', unlit: '#e7e6e0', border: '#24584e' },
      { lit: '#52705f', unlit: '#e9e2d5', border: '#3f5548' },
      { lit: '#7d6450', unlit: '#ece5d8', border: '#57483b' },
    ];
    const expected = { lit: '#0f2f45', unlit: '#4a8fa6', border: '#a9cfd9' };

    for (const legacy of legacySets) {
      const app = JSON.parse(await readFile(appFile, 'utf8'));
      app.ui = { ...app.ui, footprintColors: legacy };
      await writeFile(appFile, JSON.stringify(app), 'utf8');

      await server.close();
      server = await startServer(dataDir);

      const boot = (await server.app.inject({ method: 'GET', url: '/api/bootstrap' })).json();
      expect(boot.readOnly).toBe(false);
      expect(boot.app.ui.footprintColors).toEqual(expected);

      // 迁移结果落盘，不是每次启动临时替换。
      const onDisk = JSON.parse(await readFile(appFile, 'utf8'));
      expect(onDisk.ui.footprintColors).toEqual(expected);
    }
  });

  it('JSON 损坏时从 .bak 自动恢复；主备都损坏时进入只读且不清空数据', async () => {
    const photo = await importOne(server.app);
    const notesFile = path.join(dataDir, 'library', 'notes.json');
    await writeFile(notesFile, '{"version":1,"notes":[]}', 'utf8');

    // 触发一次写入以生成 notes.json.bak
    await server.app.inject({
      method: 'POST',
      url: '/api/notes',
      payload: { text: '备份前的随笔' },
    });
    // 写入第二条随笔，使 notes.json.bak 里保留第一条
    await server.app.inject({
      method: 'POST',
      url: '/api/notes',
      payload: { text: '第二条随笔' },
    });
    await server.close();

    const primary = path.join(dataDir, 'library', 'notes.json');
    await writeFile(primary, '{ 坏掉的 json', 'utf8');
    server = await startServer(dataDir);
    const recovered = (await server.app.inject({ method: 'GET', url: '/api/notes' })).json();
    expect(recovered).toHaveLength(1);
    expect(recovered[0].text).toBe('备份前的随笔');
    expect(server.store.alerts.some((a) => a.message.includes('.bak'))).toBe(true);
    expect(server.store.readOnly).toBe(false);

    await server.close();
    await writeFile(primary, '{ 坏掉的主文件', 'utf8');
    await writeFile(`${primary}.bak`, '{ 坏掉的备份', 'utf8');
    server = await startServer(dataDir);
    expect(server.store.readOnly).toBe(true);
    // 损坏的 notes 读不出来，但其他数据文件必须原样保留，不能被清空
    const notesAfterCorrupt = (await server.app.inject({ method: 'GET', url: '/api/notes' })).json();
    expect(notesAfterCorrupt).toHaveLength(0);
    const photos = (await server.app.inject({ method: 'GET', url: '/api/photos' })).json();
    expect(photos.total).toBe(1);

    const denied = await server.app.inject({
      method: 'POST',
      url: '/api/notes',
      payload: { text: '不该写进去' },
    });
    expect(denied.statusCode).toBe(503);
    expect(denied.json().error.code).toBe('DATA_READONLY');
    expect(photo.id).toBeTruthy();
  });
});
