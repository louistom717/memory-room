import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { SPINE_GAP_MM } from '../../src/shared/albumLayout.ts';
import { cleanupDir, importOne, startServer, tempDir, type TestServer } from './helpers.ts';

describe('影集自由排版接口', () => {
  let dataDir: string;
  let server: TestServer;
  let albumId: string;
  let photoIds: string[];

  beforeAll(async () => {
    dataDir = await tempDir('memory-album-layout-');
    server = await startServer(dataDir);
    const a = await importOne(server.app, 'layout-a.jpg', '#883322');
    const b = await importOne(server.app, 'layout-b.jpg', '#338833');
    const c = await importOne(server.app, 'layout-c.jpg', '#333388');
    photoIds = [a.id, b.id, c.id];
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  it('创建影集时保存自由排版：一页多图、单独文字页、越界坐标被夹回', async () => {
    const res = await server.app.inject({
      method: 'POST',
      url: '/api/albums',
      payload: {
        title: '排版测试',
        photoIds,
        stylePreset: 'editorial',
        typography: { titleFont: 'serif', bodyPosition: 'bottom', bodySize: 'md' },
        layout: [
          {
            id: 'p1',
            elements: [
              { id: 'cover-photo', kind: 'photo', photoId: photoIds[0], x: -0.4, y: 0.1, w: 0.8, h: 0.5 },
              { id: 'cover-title', kind: 'text', text: '封面标题', role: 'title', x: 0.1, y: 0.7, w: 0.8, h: 0.16 },
            ],
          },
          {
            id: 'p2',
            elements: [
              { id: 'p2-a', kind: 'photo', photoId: photoIds[1], x: 0.05, y: 0.06, w: 0.42, h: 0.4 },
              { id: 'p2-b', kind: 'photo', photoId: photoIds[2], x: 0.52, y: 0.06, w: 0.42, h: 0.4 },
            ],
          },
          {
            id: 'p3',
            elements: [
              { id: 'p3-text', kind: 'text', text: '只有文字的一页', role: 'body', x: 0.12, y: 0.4, w: 0.76, h: 0.2 },
            ],
          },
        ],
      },
    });
    expect(res.statusCode).toBe(201);
    albumId = res.json().id;
    // 照片允许越出页边，至少保留 15% 在页内；-0.4 起的封面照仍有 40% 可见
    expect(res.json().layout[0].elements[0].x).toBe(-0.4);

    const detail = await server.app.inject({ method: 'GET', url: `/api/albums/${albumId}` });
    const body = detail.json();
    expect(body.pages).toHaveLength(3);
    expect(body.pages[0].kind).toBe('cover');
    // 书名是唯一正式命名：封面标题元素（role=title）的内容会被同步成影集标题
    const coverTitle = body.pages[0].textBlocks.find((block: { role?: string }) => block.role === 'title');
    expect(coverTitle?.text).toBe('排版测试');
    expect(body.pages[1].blocks.map((block: { photoId: string }) => block.photoId)).toEqual([
      photoIds[1],
      photoIds[2],
    ]);
    expect(body.pages[2].blocks).toHaveLength(0);
    expect(body.pages[2].textBlocks.map((block: { text: string }) => block.text)).toEqual(['只有文字的一页']);
  });

  it('PATCH 修改排版后阅读页随之变化', async () => {
    const patch = await server.app.inject({
      method: 'PATCH',
      url: `/api/albums/${albumId}`,
      payload: {
        layout: [
          { id: 'p1', elements: [] },
          {
            id: 'p2',
            elements: [
              { id: 'only', kind: 'photo', photoId: photoIds[0], x: 0.2, y: 0.2, w: 0.6, h: 0.5 },
              { id: 'caption', kind: 'text', text: '改过的说明', role: 'body', x: 0.2, y: 0.76, w: 0.6, h: 0.12 },
            ],
          },
        ],
      },
    });
    expect(patch.statusCode).toBe(200);
    const detail = await server.app.inject({ method: 'GET', url: `/api/albums/${albumId}` });
    const body = detail.json();
    expect(body.pages).toHaveLength(2);
    expect(body.pages[0].blocks).toHaveLength(0);
    expect(body.pages[1].blocks).toHaveLength(1);
    expect(body.pages[1].textBlocks[0].text).toBe('改过的说明');
  });

  it('自定义排版导出的 PDF 按双页版面重排：封面单页，其余两两并排', async () => {
    const res = await server.app.inject({
      method: 'POST',
      url: `/api/albums/${albumId}/export`,
      payload: { preset: 'a4', includeNotes: false },
    });
    expect(res.statusCode).toBe(200);
    const download = await server.app.inject({ method: 'GET', url: res.json().downloadUrl });
    expect(download.statusCode).toBe(200);
    const doc = await PDFDocument.load(download.rawPayload);
    // 2 页排版：封面单页 + 一张双页版面（右半留白）
    expect(doc.getPageCount()).toBe(2);
    const [cover, spread] = doc.getPages();
    expect(cover.getSize().width).toBeCloseTo(210 * 2.834645669, 1);
    expect(spread.getSize().width).toBeCloseTo((420 + SPINE_GAP_MM) * 2.834645669, 1);
    expect(spread.getSize().height).toBeCloseTo(297 * 2.834645669, 1);
  });

  it('layout 传 null 时恢复按风格自动分页', async () => {
    const patch = await server.app.inject({
      method: 'PATCH',
      url: `/api/albums/${albumId}`,
      payload: { layout: null },
    });
    expect(patch.statusCode).toBe(200);
    expect(patch.json().layout).toBeNull();
    const detail = await server.app.inject({ method: 'GET', url: `/api/albums/${albumId}` });
    const body = detail.json();
    expect(body.pages).toHaveLength(4); // 封面 + 3 张单页
  });
});
