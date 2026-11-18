import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  COVER_PRESETS,
  COVER_PRESET_IDS,
  coverTexts,
  normalizeCoverPreset,
} from '../../src/shared/coverPresets.ts';
import { cleanupDir, startServer, tempDir, type TestServer } from '../server/helpers.ts';

const component = readFileSync(new URL('../../src/client/components/AlbumCover.tsx', import.meta.url), 'utf8');
const editor = readFileSync(new URL('../../src/client/pages/AlbumEditor.tsx', import.meta.url), 'utf8');
const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

describe('封面版式：四种杂志预设', () => {
  it('提供高端时尚、家居建筑、旅行地理与先锋潮流', () => {
    expect(COVER_PRESET_IDS).toEqual(['fashion', 'home', 'travel', 'street']);
    expect(COVER_PRESET_IDS.map((id) => COVER_PRESETS[id].label)).toEqual([
      '高端时尚',
      '家居建筑',
      '旅行地理',
      '先锋潮流',
    ]);
    for (const id of COVER_PRESET_IDS) {
      expect(COVER_PRESETS[id].placeholder).toContain('待选择');
      expect(COVER_PRESETS[id].description.length).toBeGreaterThan(8);
    }
    expect(normalizeCoverPreset('travel')).toBe('travel');
    expect(normalizeCoverPreset('unknown')).toBe('classic');
  });

  it('每个版式都有刊名、主标题与栏目说明的文字层级', () => {
    for (const id of COVER_PRESET_IDS) {
      const texts = coverTexts(id, '八月在海边', 12);
      expect(texts.masthead.length).toBeGreaterThan(0);
      expect(texts.kicker.length).toBeGreaterThan(0);
      expect(texts.title).toBe('八月在海边');
      expect(texts.columns).toHaveLength(2);
      expect(texts.columns[1]).toContain('12');
      expect(texts.credit.length).toBeGreaterThan(0);
    }
    expect(coverTexts('home', '').title).toBe('未命名影集');
  });

  it('主体画面使用用户照片，没有照片时只显示占位', () => {
    expect(component).toContain('{photoId ? (');
    expect(component).toContain('/media/thumb/${photoId}/1600');
    expect(component).toContain('cover-placeholder');
    expect(component).toContain('cover-masthead');
    expect(component).toContain('cover-main-title');
    expect(component).toContain('cover-columns');
    expect(component).not.toContain('unsplash');
  });

  it('编辑器可切换四种版式并随影集保存，阅读器按版式渲染封面', () => {
    expect(editor).toContain('COVER_PRESET_IDS.map');
    expect(editor).toContain('setCoverPreset(presetId)');
    expect(editor).toContain('coverPreset,');
    expect(reader).toContain('normalizeCoverPreset(album.coverPreset) !== \'classic\'');
    expect(reader).toContain('<AlbumCover');
  });

  it('封面画幅是 2:3 竖版，版式全部由 CSS 层级排版', () => {
    expect(css).toContain('.album-cover-art');
    expect(css).toMatch(/\.album-cover-art \{[^}]*aspect-ratio: 2 \/ 3/s);
    for (const id of COVER_PRESET_IDS) {
      expect(css).toContain(`.cover-${id} .cover-masthead`);
      expect(css).toContain(`.cover-${id} .cover-main-title`);
    }
    expect(css).toMatch(/\.cover-fashion \.cover-masthead \{[^}]*font-size: 16cqw/s);
    expect(css).toMatch(/\.cover-street \.cover-main-title \{[^}]*transform: rotate\(-2\.4deg\)/s);
  });
});

describe('封面版式：写入接口', () => {
  let dir: string;
  let server: TestServer;

  beforeEach(async () => {
    dir = await tempDir('memory-cover-');
    server = await startServer(dir);
  });

  afterEach(async () => {
    await server.close();
    await cleanupDir(dir);
  });

  it('创建时保存版式，更新时切换，非法值回到经典', async () => {
    const created = await server.app.inject({
      method: 'POST',
      url: '/api/albums',
      payload: {
        title: '封面测试',
        photoIds: ['photo-1'],
        stylePreset: 'editorial',
        typography: { titleFont: 'serif', bodyPosition: 'bottom', bodySize: 'md' },
        coverPreset: 'street',
      },
    });
    expect(created.statusCode).toBe(201);
    const album = created.json();
    expect(album.coverPreset).toBe('street');

    const patched = await server.app.inject({
      method: 'PATCH',
      url: `/api/albums/${album.id}`,
      payload: { coverPreset: 'home' },
    });
    expect(patched.json().coverPreset).toBe('home');

    const invalid = await server.app.inject({
      method: 'PATCH',
      url: `/api/albums/${album.id}`,
      payload: { coverPreset: 'vogue' },
    });
    expect(invalid.json().coverPreset).toBe('classic');
  });
});
