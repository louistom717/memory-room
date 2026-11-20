import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupDir, importOne, startServer, tempDir, type TestServer } from './helpers.ts';

describe('P3 影集数据与编辑', () => {
  let dataDir: string;
  let server: TestServer;

  beforeAll(async () => {
    dataDir = await tempDir('memory-p3-');
    server = await startServer(dataDir);
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  it('创建影集：默认封面、四套风格、版式页序与随笔正文', async () => {
    const a = await importOne(server.app, 'a.jpg', '#884422');
    const b = await importOne(server.app, 'b.jpg', '#226644');
    const c = await importOne(server.app, 'c.jpg', '#333399');
    await server.app.inject({
      method: 'POST',
      url: '/api/notes',
      payload: { text: '这一页的随笔', photoIds: [b.id] },
    });

    const invalid = await server.app.inject({
      method: 'POST',
      url: '/api/albums',
      payload: { title: '', photoIds: [a.id] },
    });
    expect(invalid.statusCode).toBe(400);

    const noPhotos = await server.app.inject({
      method: 'POST',
      url: '/api/albums',
      payload: { title: '空册子' },
    });
    expect(noPhotos.statusCode).toBe(400);

    const created = await server.app.inject({
      method: 'POST',
      url: '/api/albums',
      payload: {
        title: '八月在海边',
        photoIds: [a.id, b.id, c.id],
        stylePreset: 'diary',
        typography: { titleFont: 'sans', bodyPosition: 'top', bodySize: 'lg' },
      },
    });
    expect(created.statusCode).toBe(201);
    const album = created.json();
    expect(album.coverPhotoId).toBe(a.id);
    expect(album.stylePreset).toBe('diary');
    expect(album.typography).toEqual({
      titleFont: 'sans',
      bodyPosition: 'top',
      bodySize: 'lg',
      textDirection: 'ltr',
      textOrientation: 'horizontal',
      textVerticalAlign: 'top',
    });

    const detail = (await server.app.inject({ method: 'GET', url: `/api/albums/${album.id}` })).json();
    expect(detail.pages).toHaveLength(3); // 封面 + 2 页（diary 每页两张）
    expect(detail.pages[0].kind).toBe('cover');
    expect(detail.pages[0].blocks[0].photoId).toBe(a.id);
    expect(detail.pages[1].blocks.map((b2: { photoId: string }) => b2.photoId)).toEqual([a.id, b.id]);
    expect(detail.pages[2].blocks.map((b2: { photoId: string }) => b2.photoId)).toEqual([c.id]);
    expect(detail.pages[1].blocks[1].noteText).toBe('这一页的随笔');
    expect(detail.pages[1].pageNumber).toBe(2);
    expect(detail.pages[2].pageNumber).toBe(3);

    const list = (await server.app.inject({ method: 'GET', url: '/api/albums' })).json();
    expect(list.map((item: { id: string }) => item.id)).toContain(album.id);
  });

  it('编辑影集：改顺序、加照片、换风格与封面、换文字样式', async () => {
    const photos = (await server.app.inject({ method: 'GET', url: '/api/photos' })).json().items;
    const [a, b, c] = photos;
    const d = await importOne(server.app, 'd.jpg', '#775533');
    const albums = (await server.app.inject({ method: 'GET', url: '/api/albums' })).json();
    const album = albums[0];

    const patched = await server.app.inject({
      method: 'PATCH',
      url: `/api/albums/${album.id}`,
      payload: {
        title: '九月再去看海',
        photoIds: [c.id, d.id, a.id],
        coverPhotoId: d.id,
        stylePreset: 'cinema',
        typography: { titleFont: 'serif', bodyPosition: 'bottom', bodySize: 'sm' },
      },
    });
    expect(patched.statusCode).toBe(200);
    const updated = patched.json();
    expect(updated.title).toBe('九月再去看海');
    expect(updated.photoIds).toEqual([c.id, d.id, a.id]);
    expect(updated.coverPhotoId).toBe(d.id);
    expect(updated.stylePreset).toBe('cinema');
    expect(updated.typography.bodyPosition).toBe('bottom');

    const detail = (await server.app.inject({ method: 'GET', url: `/api/albums/${album.id}` })).json();
    expect(detail.pages[0].blocks[0].photoId).toBe(d.id);
    // cinema 每页一张：封面 + 3 页
    expect(detail.pages).toHaveLength(4);
    expect(detail.pages[1].blocks[0].photoId).toBe(c.id);
    expect(detail.pages[2].blocks[0].photoId).toBe(d.id);
    expect(detail.album.title).toBe('九月再去看海');

    const removed = await server.app.inject({ method: 'DELETE', url: `/api/albums/${album.id}` });
    expect(removed.statusCode).toBe(200);
    const after = (await server.app.inject({ method: 'GET', url: '/api/albums' })).json();
    expect(after.some((item: { id: string }) => item.id === album.id)).toBe(false);
    const stillPhotos = (await server.app.inject({ method: 'GET', url: '/api/photos' })).json();
    expect(stillPhotos.total).toBe(4);
  });
});
