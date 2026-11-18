import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupDir, startServer, tempDir, type TestServer } from './helpers.ts';

const OLD_ALBUM = {
  id: 'legacy',
  title: '旧影集',
  coverPhotoId: null,
  photoIds: ['p1', 'p2'],
  stylePreset: 'editorial',
  typography: { titleFont: 'serif', bodyPosition: 'bottom', bodySize: 'md' },
  layout: [
    {
      id: 'cover',
      elements: [
        { id: 'cover-title', kind: 'text', role: 'title', text: '旧的封面刊名', x: 0.1, y: 0.7, w: 0.8, h: 0.15 },
        { id: 'cover-sub', kind: 'text', role: 'body', text: '保留的副标题', x: 0.1, y: 0.88, w: 0.8, h: 0.08 },
      ],
    },
    {
      id: 'inner',
      elements: [{ id: 'inner-text', kind: 'text', text: '内页文字', x: 0.1, y: 0.1, w: 0.6, h: 0.1 }],
    },
  ],
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-02T00:00:00.000Z',
  lastExportAt: null,
};

describe('旧影集数据迁移', () => {
  let dataDir: string;
  let server: TestServer;

  beforeAll(async () => {
    dataDir = await tempDir('memory-album-migrate-');
    await mkdir(path.join(dataDir, 'library'), { recursive: true });
    await writeFile(
      path.join(dataDir, 'library', 'albums.json'),
      JSON.stringify({ version: 1, albums: [OLD_ALBUM] }),
      'utf8',
    );
    server = await startServer(dataDir);
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  it('读取时补齐新字段，书名同步到封面刊名', async () => {
    const res = await server.app.inject({ method: 'GET', url: '/api/albums/legacy' });
    expect(res.statusCode).toBe(200);
    const { album, pages } = res.json();
    expect(album.pageRatio).toBe('portrait');
    expect(album.coverPreset).toBe('travel');
    expect(album.coverTextsSeeded).toBe(true);
    expect(album.spineTexts.map((entry: { slot: string }) => entry.slot)).toEqual([
      'author',
      'issue',
      'publisher',
    ]);
    expect(album.layout[0].elements[0].text).toBe('旧影集');
    expect(album.layout[0].elements[1].text).toBe('保留的副标题');
    expect(album.layout[1].elements[0].text).toBe('内页文字');
    expect(pages[0].textBlocks[0].text).toBe('旧影集');
  });

  it('迁移结果落盘，后续读取不再依赖运行时补字段', async () => {
    const raw = JSON.parse(await readFile(path.join(dataDir, 'library', 'albums.json'), 'utf8'));
    const stored = raw.albums[0];
    expect(stored.spineTexts).toHaveLength(3);
    expect(stored.pageRatio).toBe('portrait');
    expect(stored.coverTextsSeeded).toBe(true);
    expect(stored.layout[0].elements[0].text).toBe('旧影集');
  });

  it('改书名后封面刊名跟随，书脊文字独立编辑', async () => {
    const patch = await server.app.inject({
      method: 'PATCH',
      url: '/api/albums/legacy',
      payload: {
        title: '新的书名',
        spineTexts: [
          { id: 'spine-author', slot: 'author', text: '李四' },
          { id: 'spine-publisher', slot: 'publisher', text: '某某出版社' },
        ],
      },
    });
    expect(patch.statusCode).toBe(200);
    const body = patch.json();
    expect(body.title).toBe('新的书名');
    expect(body.layout[0].elements[0].text).toBe('新的书名');
    expect(body.spineTexts).toHaveLength(2);
    expect(body.spineTexts[0].text).toBe('李四');

    const detail = await server.app.inject({ method: 'GET', url: '/api/albums/legacy' });
    expect(detail.json().pages[0].textBlocks[0].text).toBe('新的书名');
  });
});
