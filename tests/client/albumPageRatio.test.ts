import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  PAGE_RATIOS,
  normalizePageRatio,
  pageRatioCss,
  spreadRatioCss,
} from '../../src/shared/albumLayout.ts';
import { cleanupDir, startServer, tempDir, type TestServer } from '../server/helpers.ts';

const editor = readFileSync(new URL('../../src/client/pages/AlbumEditor.tsx', import.meta.url), 'utf8');
const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

describe('页面比例：三种画幅', () => {
  it('提供竖版经典、正方形 1:1 与横版宽幅', () => {
    expect(Object.keys(PAGE_RATIOS)).toEqual(['portrait', 'square', 'landscape']);
    expect(PAGE_RATIOS.portrait.label).toBe('竖版经典');
    expect(PAGE_RATIOS.square.label).toBe('正方形 1:1');
    expect(PAGE_RATIOS.landscape.label).toBe('横版宽幅');
    expect(pageRatioCss('portrait')).toBe('210 / 297');
    expect(pageRatioCss('square')).toBe('1 / 1');
    expect(pageRatioCss('landscape')).toBe('297 / 210');
  });

  it('未知比例回落到竖版，旧影集不会画歪', () => {
    expect(normalizePageRatio('landscape')).toBe('landscape');
    expect(normalizePageRatio(undefined)).toBe('portrait');
    expect(normalizePageRatio('a5')).toBe('portrait');
  });

  it('编辑器的画布与阅读器共用同一个比例值', () => {
    expect(editor).toContain('PAGE_RATIOS[ratio].label');
    expect(editor).toContain("className={`layout-canvas ratio-${pageRatio} template-${activeTemplate}`}");
    expect(editor).toContain('aspectRatio: pageRatioCss(pageRatio)');
    expect(reader).toContain('aspectRatio: spreadRatioCss(album.pageRatio)');
    expect(reader).toContain('className={`page reader-shell style-${album.stylePreset} ratio-${normalizePageRatio(album.pageRatio)}`}');
    expect(css).toContain('.layout-canvas.ratio-landscape');
    // 双页摊平是单页的两倍宽，页面形状仍由页面比例决定
    expect(css).toMatch(/\.reader-half \{[^}]*width: 50%/s);
    expect(spreadRatioCss('portrait')).toBe('420 / 297');
    expect(spreadRatioCss('square')).toBe('2 / 1');
    expect(spreadRatioCss('landscape')).toBe('594 / 210');
  });
});

describe('页面比例：写入接口', () => {
  let dir: string;
  let server: TestServer;

  beforeEach(async () => {
    dir = await tempDir('memory-ratio-');
    server = await startServer(dir);
  });

  afterEach(async () => {
    await server.close();
    await cleanupDir(dir);
  });

  it('创建时保存横版，更新时可切回方形，非法值回落竖版', async () => {
    const created = await server.app.inject({
      method: 'POST',
      url: '/api/albums',
      payload: {
        title: '宽幅测试',
        photoIds: ['photo-1'],
        stylePreset: 'editorial',
        typography: { titleFont: 'serif', bodyPosition: 'bottom', bodySize: 'md' },
        pageRatio: 'landscape',
      },
    });
    expect(created.statusCode).toBe(201);
    const album = created.json();
    expect(album.pageRatio).toBe('landscape');

    const patched = await server.app.inject({
      method: 'PATCH',
      url: `/api/albums/${album.id}`,
      payload: { pageRatio: 'square' },
    });
    expect(patched.statusCode).toBe(200);
    expect(patched.json().pageRatio).toBe('square');

    const invalid = await server.app.inject({
      method: 'PATCH',
      url: `/api/albums/${album.id}`,
      payload: { pageRatio: 'a5' },
    });
    expect(invalid.statusCode).toBe(200);
    expect(invalid.json().pageRatio).toBe('portrait');

    const detail = await server.app.inject({ method: 'GET', url: `/api/albums/${album.id}` });
    expect(detail.json().album.pageRatio).toBe('portrait');
  });
});
