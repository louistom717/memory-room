import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  cleanupDir,
  importOne,
  multipartBody,
  startServer,
  tempDir,
  type TestServer,
} from './helpers.ts';

function multipartWithField(
  field: string,
  file: { filename: string; contentType: string; data: Buffer },
): { payload: Buffer; headers: Record<string, string> } {
  const boundary = '----memoryrestoreboundary';
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="${field}"; filename="${file.filename}"\r\nContent-Type: ${file.contentType}\r\n\r\n`,
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  return {
    payload: Buffer.concat([head, file.data, tail]),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  };
}

async function listFilesRecursive(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const out: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await listFilesRecursive(full)));
    else out.push(full);
  }
  return out;
}

describe('P2 随笔 / 引用删除 / 备份恢复', () => {
  let dataDir: string;
  let server: TestServer;

  beforeAll(async () => {
    dataDir = await tempDir('memory-p2-');
    server = await startServer(dataDir);
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  it('随笔可创建、关联照片、改正文、设年度提醒，首页摘录随之更新', async () => {
    const photo = await importOne(server.app, 'note-photo.jpg', '#446688');

    const created = await server.app.inject({
      method: 'POST',
      url: '/api/notes',
      payload: { text: '海边的风比记忆里更咸', photoIds: [photo.id], sourceModule: 'home' },
    });
    expect(created.statusCode).toBe(201);
    const note = created.json();
    expect(note.photoIds).toEqual([photo.id]);
    expect(note.calendarReminder).toBeNull();

    const forPhoto = (await server.app.inject({ method: 'GET', url: `/api/photos/${photo.id}/notes` })).json();
    expect(forPhoto).toHaveLength(1);
    expect(forPhoto[0].text).toBe('海边的风比记忆里更咸');

    const patched = await server.app.inject({
      method: 'PATCH',
      url: `/api/notes/${note.id}`,
      payload: { text: '海边的风比记忆里更咸\n第二天下了雨', calendarReminder: { enabled: true } },
    });
    expect(patched.statusCode).toBe(200);
    const updated = patched.json();
    expect(updated.text).toContain('第二天下了雨');
    expect(updated.calendarReminder.enabled).toBe(true);
    expect(updated.calendarReminder.repeatYearly).toBe(true);
    // createdAt 是 UTC ISO，提醒按本机日历日回填，和日历里随笔落点一致
    const createdAtLocal = new Date(note.createdAt);
    expect(updated.calendarReminder.month).toBe(createdAtLocal.getMonth() + 1);
    expect(updated.calendarReminder.day).toBe(createdAtLocal.getDate());

    const home = (await server.app.inject({ method: 'GET', url: '/api/home' })).json();
    expect(home.recentNotes[0].id).toBe(note.id);
    expect(home.recentNotes[0].text).toContain('第二天下了雨');

    const removed = await server.app.inject({ method: 'DELETE', url: `/api/notes/${note.id}` });
    expect(removed.statusCode).toBe(200);
    const missing = await server.app.inject({ method: 'GET', url: `/api/notes/${note.id}` });
    expect(missing.statusCode).toBe(404);
  });

  it('删除照片前返回完整引用清单；force 删除后级联清理且原图移入 .trash', async () => {
    const photo = await importOne(server.app, 'referenced.jpg', '#996644');

    const album = (
      await server.app.inject({
        method: 'POST',
        url: '/api/albums',
        payload: { title: '有它的册子', photoIds: [photo.id], stylePreset: 'editorial' },
      })
    ).json();
    expect(album.coverPhotoId).toBe(photo.id);

    const exhibitRes = await server.app.inject({
      method: 'PATCH',
      url: '/api/exhibitions/main',
      payload: { items: [{ photoId: photo.id, x: 0.4, y: 0.3, scale: 0.3, frame: 'black', label: '海边' }] },
    });
    expect(exhibitRes.statusCode).toBe(200);

    const wallRes = await server.app.inject({
      method: 'PUT',
      url: '/api/wall',
      payload: {
        items: [
          {
            type: 'polaroid',
            photoId: photo.id,
            caption: '拍立得',
            x: 0.2,
            y: 0.3,
            scale: 1,
            rotation: 2,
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
        payload: { cityName: '青岛', cityCode: 'CN-QD', lng: 120.38, lat: 36.06, visit: '2025-08-01' },
      })
    ).json();
    await server.app.inject({
      method: 'PATCH',
      url: `/api/locations/${location.id}`,
      payload: { photoIds: [photo.id] },
    });

    const note = (
      await server.app.inject({
        method: 'POST',
        url: '/api/notes',
        payload: { text: '它也出现在随笔里', photoIds: [photo.id] },
      })
    ).json();

    const refs = (await server.app.inject({ method: 'GET', url: `/api/photos/${photo.id}/refs` })).json();
    expect(refs.count).toBe(5);
    const labels = refs.refs.map((r: { label: string }) => r.label).join('|');
    expect(labels).toContain('影集 · 有它的册子');
    expect(labels).toContain('展厅 · 一号展厅');
    expect(labels).toContain('随心贴');
    expect(labels).toContain('足迹 · 青岛');
    expect(labels).toContain('随笔');

    const denied = await server.app.inject({ method: 'DELETE', url: `/api/photos/${photo.id}` });
    expect(denied.statusCode).toBe(409);
    expect(denied.json().error.code).toBe('PHOTO_IN_USE');
    expect(denied.json().error.refs).toHaveLength(5);

    const forced = await server.app.inject({ method: 'DELETE', url: `/api/photos/${photo.id}?force=1` });
    expect(forced.statusCode).toBe(200);
    expect(forced.json().removed).toBe(5);

    const photos = (await server.app.inject({ method: 'GET', url: '/api/photos' })).json();
    expect(photos.items.some((p: { id: string }) => p.id === photo.id)).toBe(false);

    const albumAfter = (await server.app.inject({ method: 'GET', url: `/api/albums/${album.id}` })).json();
    expect(albumAfter.album.photoIds).toEqual([]);
    expect(albumAfter.album.coverPhotoId).toBeNull();

    const exhibition = (await server.app.inject({ method: 'GET', url: '/api/exhibitions/main' })).json();
    expect(exhibition.items).toHaveLength(0);

    const wall = (await server.app.inject({ method: 'GET', url: '/api/wall' })).json();
    expect(wall.wall.items).toHaveLength(0);

    const locations = (await server.app.inject({ method: 'GET', url: '/api/locations' })).json();
    const qingdao = locations.locations.find((l: { id: string }) => l.id === location.id);
    expect(qingdao.photoIds).toEqual([]);

    const noteAfter = (await server.app.inject({ method: 'GET', url: `/api/notes/${note.id}` })).json();
    expect(noteAfter.photoIds).toEqual([]);

    const trashFiles = await listFilesRecursive(path.join(dataDir, '.trash'));
    expect(trashFiles.length).toBeGreaterThanOrEqual(4);
    expect(trashFiles.some((f) => f.endsWith('.jpg'))).toBe(true);

    const home = (await server.app.inject({ method: 'GET', url: '/api/home' })).json();
    expect(home.recentPhotos.some((p: { id: string }) => p.id === photo.id)).toBe(false);
  });

  it('导出备份包含数据文件与原图/缩略图，可直接下载 zip，恢复后数据完整', async () => {
    const photo = await importOne(server.app, 'backup-photo.jpg', '#665544');
    const note = (
      await server.app.inject({
        method: 'POST',
        url: '/api/notes',
        payload: { text: '备份里的随笔', photoIds: [photo.id] },
      })
    ).json();
    const album = (
      await server.app.inject({
        method: 'POST',
        url: '/api/albums',
        payload: { title: '备份里的影集', photoIds: [photo.id] },
      })
    ).json();

    const beforeCounts = (await server.app.inject({ method: 'GET', url: '/api/bootstrap' })).json().counts;

    const exported = await server.app.inject({ method: 'POST', url: '/api/backup/export' });
    expect(exported.statusCode).toBe(200);
    const meta = exported.json();
    expect(meta.fileName).toContain('影像记忆备份');
    expect(meta.bytes).toBeGreaterThan(0);

    const download = await server.app.inject({ method: 'GET', url: meta.downloadUrl });
    expect(download.statusCode).toBe(200);
    expect(download.headers['content-type']).toContain('zip');
    expect(download.rawPayload.subarray(0, 2).toString('latin1')).toBe('PK');

    // 备份包里必须带原图与缩略图，且不包含 data/backups 这类会自膨胀的目录
    const zipPaths = download.rawPayload.toString('latin1');
    expect(zipPaths).toContain('app.json');
    expect(zipPaths).toContain('library/photos.json');
    expect(zipPaths).toContain('originals/');
    expect(zipPaths).toContain('thumbs/');
    expect(zipPaths).not.toContain('backups/');

    const { payload, headers } = multipartWithField('backup', {
      filename: 'restore.zip',
      contentType: 'application/zip',
      data: download.rawPayload,
    });
    const restored = await server.app.inject({ method: 'POST', url: '/api/backup/restore', payload, headers });
    expect(restored.statusCode).toBe(200);
    const result = restored.json();
    expect(result.ok).toBe(true);
    expect(result.counts.photos).toBe(beforeCounts.photos);
    expect(result.counts.notes).toBe(beforeCounts.notes);
    expect(result.counts.albums).toBe(beforeCounts.albums);
    expect((await stat(result.rollbackDir)).isDirectory()).toBe(true);

    const photos = (await server.app.inject({ method: 'GET', url: '/api/photos' })).json();
    expect(photos.total).toBe(beforeCounts.photos);
    const notes = (await server.app.inject({ method: 'GET', url: '/api/notes' })).json();
    expect(notes.find((n: { id: string }) => n.id === note.id)?.text).toBe('备份里的随笔');
    const albums = (await server.app.inject({ method: 'GET', url: '/api/albums' })).json();
    expect(albums.find((a: { id: string }) => a.id === album.id)?.title).toBe('备份里的影集');

    const original = path.join(dataDir, ...photo.originalPath.split('/'));
    expect((await stat(original)).size).toBeGreaterThan(0);
    const thumb = await readFile(path.join(dataDir, ...photo.thumbs['640'].split('/')));
    expect(thumb.length).toBeGreaterThan(0);
  });

  it('恢复失败时保留原数据并给出明确原因', async () => {
    const before = (await server.app.inject({ method: 'GET', url: '/api/photos' })).json();
    const { payload, headers } = multipartWithField('backup', {
      filename: 'broken.zip',
      contentType: 'application/zip',
      data: Buffer.from('this is not a zip file'),
    });
    const res = await server.app.inject({ method: 'POST', url: '/api/backup/restore', payload, headers });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('RESTORE_FAILED');

    const after = (await server.app.inject({ method: 'GET', url: '/api/photos' })).json();
    expect(after.total).toBe(before.total);
  });
});
