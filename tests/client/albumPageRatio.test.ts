import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  PAGE_RATIOS,
  PAGE_RATIO_VALUES,
  normalizePageRatio,
  pageRatioCss,
} from '../../src/shared/albumLayout.ts';
import type { AlbumPageRatio } from '../../src/shared/types.ts';
import { cleanupDir, startServer, tempDir, type TestServer } from '../server/helpers.ts';

const editor = readFileSync(new URL('../../src/client/pages/AlbumEditor.tsx', import.meta.url), 'utf8');
const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');
const albums = readFileSync(new URL('../../src/client/pages/AlbumsPage.tsx', import.meta.url), 'utf8');
const cover = readFileSync(new URL('../../src/client/components/AlbumCover.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`))?.[1] ?? '';
}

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
    expect(editor).toContain('layout-canvas ratio-${pageRatio} template-${activeTemplate}');
    expect(editor).toContain('aspectRatio: pageRatioCss(pageRatio)');
    expect(reader).toContain('aspectRatio: pageRatioCss(album.pageRatio)');
    expect(reader).toContain('className={`page reader-shell style-${album.stylePreset} ratio-${normalizePageRatio(album.pageRatio)}`}');
    expect(css).toContain('.layout-canvas.ratio-landscape');
    // 普通阅读是单页，页面形状直接由页面比例决定
    expect(css).toMatch(/\.reader-page \{[^}]*aspect-ratio: 210 \/ 297/s);
    expect(css).not.toContain('.reader-half');
  });
});

describe('页面比例：预览与书架卡片跟随所选版式', () => {
  it('选风格步骤的四套预览画幅使用当前页面比例', () => {
    const styleStep = editor.slice(
      editor.indexOf("step === 3 &&"),
      editor.indexOf("step === 4 &&"),
    );
    expect(styleStep).toContain('style-preview');
    // 预览画幅与页面比例选择器在同一屏，切换后立即生效
    expect(styleStep).toContain('aspectRatio: pageRatioCss(pageRatio)');
    expect(styleStep).toContain('onClick={() => setPageRatio(ratio)}');
  });

  it('配封面、预设缩略图与生成步骤的封面预览都传入当前比例', () => {
    // 三处可见封面预览：配封面大图、五套预设缩略图、生成步骤小图
    expect((editor.match(/pageRatio=\{pageRatio\}/g) ?? []).length).toBeGreaterThanOrEqual(3);
  });

  it('封面组件把页面比例换算成交互一致的画幅，不写死竖版', () => {
    expect(cover).toContain('pageRatio?: AlbumPageRatio');
    expect(cover).toContain('aspectRatio: pageRatioCss(pageRatio)');
    expect(cover).not.toContain('aspectRatio: 2 / 3');
    // 三种比例给出三种不同的画幅字符串
    const frames = (Object.keys(PAGE_RATIOS) as AlbumPageRatio[]).map((ratio) => pageRatioCss(ratio));
    expect(new Set(frames).size).toBe(3);
  });

  it('书架卡片按真实比例陈列：同高换算宽度，竖窄横宽', () => {
    expect(albums).toContain('ratio-${normalizePageRatio(album.pageRatio)}');
    const height = Number(rule('.shelf-row').match(/--shelf-cover-height:\s*([\d.]+)px/)?.[1]);
    expect(height).toBe(321);
    // 三张卡片共用同一视觉高度，宽度 = 高度 × 页面比例
    const cover = rule('.album-cover');
    expect(cover).toContain('height: var(--shelf-cover-height)');
    expect(cover).toContain('width: 100%');
    expect(rule('.album-slot')).toContain('calc(var(--shelf-cover-height) * 210 / 297)');
    expect(rule('.album-slot.ratio-square')).toContain('width: var(--shelf-cover-height)');
    expect(rule('.album-slot.ratio-landscape')).toContain('calc(var(--shelf-cover-height) * 297 / 210)');
    // 不再单独压低横版高度
    expect(rule('.album-cover.ratio-landscape')).toBe('');
    const widths = {
      portrait: Math.round(height * PAGE_RATIO_VALUES.portrait),
      square: Math.round(height * PAGE_RATIO_VALUES.square),
      landscape: Math.round(height * PAGE_RATIO_VALUES.landscape),
    };
    expect(widths).toEqual({ portrait: 227, square: 321, landscape: 454 });
    expect(new Set(Object.values(widths)).size).toBe(3);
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
