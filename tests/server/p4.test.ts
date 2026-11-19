import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFStream } from 'pdf-lib';
import { SPINE_GAP_MM } from '../../src/shared/albumLayout.ts';
import { cleanupDir, importOne, startServer, tempDir, type TestServer } from './helpers.ts';

const MM = 2.834645669;

function contentBytes(page: import('pdf-lib').PDFPage): number {
  const contents = page.node.Contents();
  const streams: PDFStream[] = [];
  if (contents instanceof PDFArray) {
    for (let i = 0; i < contents.size(); i += 1) {
      const item = contents.lookup(i);
      if (item instanceof PDFStream) streams.push(item);
    }
  } else if (contents instanceof PDFStream) {
    streams.push(contents);
  }
  return streams.reduce((sum, stream) => sum + (stream as PDFRawStream).contents.length, 0);
}

function pageImageCount(page: import('pdf-lib').PDFPage): number {
  const resources = page.node.Resources();
  if (!resources) return 0;
  const xobjects = resources.lookup(PDFName.of('XObject'));
  if (!(xobjects instanceof PDFDict)) return 0;
  let count = 0;
  for (const [key] of xobjects.entries()) {
    // 图片以流对象存储（PDFRawStream），要按流字典里的 Subtype 判断
    const obj = xobjects.lookup(key, PDFStream);
    if (!(obj instanceof PDFStream)) continue;
    const subtype = obj.dict.lookup(PDFName.of('Subtype'));
    if (subtype instanceof PDFName && (subtype.asString() === 'Image' || subtype.toString() === '/Image')) {
      count += 1;
    }
  }
  return count;
}

function fontHasFile(font: PDFDict | undefined): boolean {
  if (!font) return false;
  // 中文字体是 Type0 复合字体，真正的 FontDescriptor 挂在 DescendantFonts 的 CID 字体上
  const candidates: PDFDict[] = [];
  const descendants = font.lookup(PDFName.of('DescendantFonts'));
  if (descendants instanceof PDFArray) {
    for (let i = 0; i < descendants.size(); i += 1) {
      const item = descendants.lookup(i);
      if (item instanceof PDFDict) candidates.push(item);
    }
  }
  candidates.push(font);
  for (const dict of candidates) {
    const descriptor = dict.lookup(PDFName.of('FontDescriptor'));
    if (descriptor instanceof PDFDict) {
      if (descriptor.has(PDFName.of('FontFile2')) || descriptor.has(PDFName.of('FontFile3'))) return true;
    }
    if (dict.has(PDFName.of('FontFile2')) || dict.has(PDFName.of('FontFile3'))) return true;
  }
  return false;
}

function embeddedFontFiles(page: import('pdf-lib').PDFPage): number {
  const resources = page.node.Resources();
  if (!resources) return 0;
  const fonts = resources.lookup(PDFName.of('Font'));
  if (!(fonts instanceof PDFDict)) return 0;
  let count = 0;
  for (const [key] of fonts.entries()) {
    const font = fonts.lookup(key, PDFDict);
    if (fontHasFile(font)) count += 1;
  }
  return count;
}

describe('P4 影集 PDF 导出', () => {
  let dataDir: string;
  let server: TestServer;
  let albumId: string;
  let notePhotoId: string;

  beforeAll(async () => {
    dataDir = await tempDir('memory-p4-');
    server = await startServer(dataDir);
    const a = await importOne(server.app, 'p4-a.jpg', '#884422');
    const b = await importOne(server.app, 'p4-b.jpg', '#226644');
    const c = await importOne(server.app, 'p4-c.jpg', '#333399');
    notePhotoId = b.id;
    await server.app.inject({
      method: 'POST',
      url: '/api/notes',
      payload: { text: '那天的风很大，海是灰蓝色的。\n我们在堤坝上走了很久。', photoIds: [b.id] },
    });
    const created = await server.app.inject({
      method: 'POST',
      url: '/api/albums',
      payload: {
        title: '八月/海边',
        photoIds: [a.id, b.id, c.id],
        stylePreset: 'editorial',
        typography: { titleFont: 'serif', bodyPosition: 'bottom', bodySize: 'md' },
      },
    });
    albumId = created.json().id;
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  it('A4 PDF 页数与共享版式一致，页面尺寸正确，照片与中文字体都嵌入', async () => {
    const res = await server.app.inject({
      method: 'POST',
      url: `/api/albums/${albumId}/export`,
      payload: { preset: 'a4', includeNotes: true },
    });
    expect(res.statusCode).toBe(200);
    const meta = res.json();
    expect(meta.preset).toBe('竖版 A4');
    expect(meta.fileName).toBe('八月_海边-a4.pdf');
    expect(meta.bytes).toBeGreaterThan(1000);

    const download = await server.app.inject({ method: 'GET', url: meta.downloadUrl });
    expect(download.statusCode).toBe(200);
    expect(download.headers['content-type']).toBe('application/pdf');
    expect(String(download.headers['content-disposition'])).toContain('attachment');
    expect(download.rawPayload.subarray(0, 5).toString('latin1')).toBe('%PDF-');

    const doc = await PDFDocument.load(download.rawPayload);
    // 封面单页 + 内页两两并排：3 张内页 = 1 张封面 + 2 张双页版面
    expect(doc.getPageCount()).toBe(3);

    const [cover, spread1, spread2] = doc.getPages();
    expect(cover.getSize().width).toBeCloseTo(210 * MM, 1);
    expect(cover.getSize().height).toBeCloseTo(297 * MM, 1);
    for (const page of [spread1, spread2]) {
      expect(page.getSize().width).toBeCloseTo((420 + SPINE_GAP_MM) * MM, 1);
      expect(page.getSize().height).toBeCloseTo(297 * MM, 1);
      expect(pageImageCount(page)).toBeGreaterThanOrEqual(1);
    }
    expect(pageImageCount(cover)).toBeGreaterThanOrEqual(1);
    expect(embeddedFontFiles(spread1)).toBeGreaterThanOrEqual(1);

    const album = (await server.app.inject({ method: 'GET', url: '/api/albums' })).json();
    expect(album.find((item: { id: string }) => item.id === albumId).lastExportAt).toBeTruthy();
  });

  it('方形版式页尺寸为 210×210，页数不变', async () => {
    const res = await server.app.inject({
      method: 'POST',
      url: `/api/albums/${albumId}/export`,
      payload: { preset: 'square', includeNotes: true },
    });
    expect(res.statusCode).toBe(200);
    const download = await server.app.inject({ method: 'GET', url: res.json().downloadUrl });
    const doc = await PDFDocument.load(download.rawPayload);
    expect(doc.getPageCount()).toBe(3);
    const [cover, ...spreads] = doc.getPages();
    expect(cover.getSize().width).toBeCloseTo(210 * MM, 1);
    expect(cover.getSize().height).toBeCloseTo(210 * MM, 1);
    for (const page of spreads) {
      const { width, height } = page.getSize();
      expect(width).toBeCloseTo((420 + SPINE_GAP_MM) * MM, 1);
      expect(height).toBeCloseTo(210 * MM, 1);
    }
  });

  it('勾选随笔正文时内容流确实更长（正文被绘制进 PDF）', async () => {
    const withNotes = await server.app.inject({
      method: 'POST',
      url: `/api/albums/${albumId}/export`,
      payload: { preset: 'a4', includeNotes: true },
    });
    const withoutNotes = await server.app.inject({
      method: 'POST',
      url: `/api/albums/${albumId}/export`,
      payload: { preset: 'a4', includeNotes: false },
    });
    const withDoc = await PDFDocument.load(
      (await server.app.inject({ method: 'GET', url: withNotes.json().downloadUrl })).rawPayload,
    );
    const withoutDoc = await PDFDocument.load(
      (await server.app.inject({ method: 'GET', url: withoutNotes.json().downloadUrl })).rawPayload,
    );
    expect(withDoc.getPageCount()).toBe(withoutDoc.getPageCount());
    // editorial 每页一张：索引 1 是含随笔的那张照片（b）所在的右页
    const withSize = contentBytes(withDoc.getPages()[1]);
    const withoutSize = contentBytes(withoutDoc.getPages()[1]);
    expect(withSize).toBeGreaterThan(withoutSize);
  });

  it('影集不存在时导出返回 404，下载未知文件返回 404', async () => {
    const missing = await server.app.inject({
      method: 'POST',
      url: '/api/albums/not-exist/export',
      payload: { preset: 'a4' },
    });
    expect(missing.statusCode).toBe(404);
    const badFile = await server.app.inject({ method: 'GET', url: '/api/exports/ffffffff-a4-1.pdf' });
    expect(badFile.statusCode).toBe(404);
    const badName = await server.app.inject({ method: 'GET', url: '/api/exports/app.json' });
    expect(badName.statusCode).toBe(400);
  });
});
