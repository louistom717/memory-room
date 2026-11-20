import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupDir, importOne, startServer, tempDir, type TestServer } from './helpers.ts';

function noteItem(noteId: string, paperImage: string | null) {
  return {
    id: 'note-custom-paper',
    type: 'note',
    noteId,
    paperColor: '#f3e7c9',
    paperImage,
    x: 0.3,
    y: 0.4,
    scale: 1,
    rotation: 0,
    zIndex: 1,
  };
}

describe('随心贴自定义背景板与便签纸', () => {
  let dataDir: string;
  let server: TestServer;
  let photoId = '';
  let noteId = '';

  beforeAll(async () => {
    dataDir = await tempDir('memory-wall-custom-');
    server = await startServer(dataDir);
    photoId = (await importOne(server.app)).id;
    const noteRes = await server.app.inject({
      method: 'POST',
      url: '/api/notes',
      payload: { text: '自定义纸上的便签', sourceModule: 'wall' },
    });
    expect(noteRes.statusCode).toBe(201);
    noteId = noteRes.json().id;
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  it('背景板、便签纸库与便签纸图片都能保存，并在重启后保留', async () => {
    const res = await server.app.inject({
      method: 'PUT',
      url: '/api/wall',
      payload: {
        wallpaper: 'linen',
        items: [noteItem(noteId, photoId)],
        backgroundImage: photoId,
        customPapers: [photoId],
      },
    });
    expect(res.statusCode).toBe(200);
    const saved = res.json();
    expect(saved.backgroundImage).toBe(photoId);
    expect(saved.customPapers).toEqual([photoId]);
    expect(saved.items[0].paperImage).toBe(photoId);

    // 同一张照片同时作背景与便签纸，引用面板仍然只算一项随心贴
    const refs = await server.app.inject({ method: 'GET', url: `/api/photos/${photoId}/refs` });
    expect(refs.statusCode).toBe(200);
    expect(refs.json().refs.filter((ref: { module: string }) => ref.module === 'wall')).toHaveLength(1);

    await server.close();
    server = await startServer(dataDir);
    const reread = await server.app.inject({ method: 'GET', url: '/api/wall' });
    const wall = reread.json().wall;
    expect(wall.backgroundImage).toBe(photoId);
    expect(wall.customPapers).toEqual([photoId]);
    expect(wall.items[0].paperImage).toBe(photoId);
  });

  it('自定义便签纸图片透明度可保存、夹取，重启后保留', async () => {
    const res = await server.app.inject({
      method: 'PUT',
      url: '/api/wall',
      payload: { items: [{ ...noteItem(noteId, photoId), paperOpacity: 0.25 }] },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().items[0].paperOpacity).toBe(0.25);

    await server.close();
    server = await startServer(dataDir);
    const reread = await server.app.inject({ method: 'GET', url: '/api/wall' });
    expect(reread.json().wall.items[0].paperOpacity).toBe(0.25);

    const clamped = await server.app.inject({
      method: 'PUT',
      url: '/api/wall',
      payload: { items: [{ ...noteItem(noteId, photoId), paperOpacity: 9 }] },
    });
    expect(clamped.statusCode).toBe(200);
    expect(clamped.json().items[0].paperOpacity).toBe(1);
  });

  it('引用不存在的照片时自动退回：背景清空、纸库过滤、便签回到纯色', async () => {
    const res = await server.app.inject({
      method: 'PUT',
      url: '/api/wall',
      payload: {
        wallpaper: 'linen',
        items: [noteItem(noteId, 'missing-photo')],
        backgroundImage: 'missing-photo',
        customPapers: ['missing-photo', photoId],
      },
    });
    expect(res.statusCode).toBe(200);
    const saved = res.json();
    expect(saved.backgroundImage).toBeNull();
    expect(saved.customPapers).toEqual([photoId]);
    expect(saved.items[0].paperImage).toBeNull();
  });

  it('删除照片时清掉背景、纸库与便签纸上的引用', async () => {
    await server.app.inject({
      method: 'PUT',
      url: '/api/wall',
      payload: {
        wallpaper: 'linen',
        items: [noteItem(noteId, photoId)],
        backgroundImage: photoId,
        customPapers: [photoId],
      },
    });

    const removed = await server.app.inject({ method: 'DELETE', url: `/api/photos/${photoId}?force=1` });
    expect(removed.statusCode).toBe(200);

    const wallRes = await server.app.inject({ method: 'GET', url: '/api/wall' });
    const wall = wallRes.json().wall;
    expect(wall.backgroundImage).toBeNull();
    expect(wall.customPapers).toEqual([]);
    expect(wall.items[0].paperImage).toBeNull();
    // 便签本身还挂在墙上，只是换回纯色纸
    expect(wall.items).toHaveLength(1);
  });
});
