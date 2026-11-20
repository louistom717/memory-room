import { describe, expect, it } from 'vitest';
import {
  albumTitle,
  defaultSpineTexts,
  normalizeAlbumCoverColors,
  normalizeAlbumRecord,
  normalizeSpineTexts,
  resolveCoverRegionColors,
} from '../../src/shared/albumModel.ts';
import { normalizeAlbumLayout } from '../../src/shared/albumLayout.ts';

const baseAlbum = {
  id: 'a1',
  title: '旧影集',
  coverPhotoId: null,
  photoIds: ['p1', 'p2'],
  stylePreset: 'gallery',
  typography: { titleFont: 'sans', bodyPosition: 'side', bodySize: 'lg' },
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-02T00:00:00.000Z',
  lastExportAt: null,
};

describe('影集数据模型迁移', () => {
  it('旧影集补齐页面比例、封面预设与书脊文字，原有数据不丢', () => {
    const album = normalizeAlbumRecord({ ...baseAlbum });
    expect(album.title).toBe('旧影集');
    expect(album.pageRatio).toBe('portrait');
    expect(album.coverPreset).toBe('travel');
    expect(album.coverTextsSeeded).toBe(true);
    expect(album.spineTexts?.map((entry) => entry.slot)).toEqual(['author', 'issue', 'publisher']);
    expect(album.photoIds).toEqual(['p1', 'p2']);
    expect(album.stylePreset).toBe('gallery');
    expect(album.typography.titleFont).toBe('sans');
    expect(album.layout).toBeNull();
  });

  it('封面标题元素跟随书名，正文文字保持原样', () => {
    const album = normalizeAlbumRecord({
      ...baseAlbum,
      layout: [
        {
          id: 'cover',
          elements: [
            { id: 'cover-title', kind: 'text', role: 'title', text: '旧封面标题', x: 0.1, y: 0.7, w: 0.8, h: 0.15 },
            { id: 'cover-sub', kind: 'text', role: 'body', text: '副标题保留', x: 0.1, y: 0.88, w: 0.8, h: 0.08 },
          ],
        },
        { id: 'inner', elements: [{ id: 't', kind: 'text', text: '内页文字', x: 0.1, y: 0.1, w: 0.6, h: 0.1 }] },
      ],
    });
    expect(album.layout?.[0].elements[0].text).toBe('旧影集');
    expect(album.layout?.[0].elements[1].text).toBe('副标题保留');
    expect(album.layout?.[1].elements[0].text).toBe('内页文字');
  });

  it('封面没有标题元素时补一个，保证刊名可见', () => {
    const album = normalizeAlbumRecord({
      ...baseAlbum,
      layout: [{ id: 'cover', elements: [{ id: 'photo', kind: 'photo', photoId: 'p1', x: 0, y: 0, w: 1, h: 1 }] }],
    });
    const titles = album.layout?.[0].elements.filter((element) => element.role === 'title') ?? [];
    expect(titles).toHaveLength(1);
    expect(titles[0].text).toBe('旧影集');
  });

  it('旧封面只有默认标题时，按版式铺好可编辑文字框', () => {
    const album = normalizeAlbumRecord({
      ...baseAlbum,
      coverPreset: 'bw',
      layout: [
        {
          id: 'cover',
          elements: [
            { id: 'cover-photo', kind: 'photo', photoId: 'p1', x: 0, y: 0, w: 1, h: 1 },
            { id: 'cover-title', kind: 'text', role: 'title', text: '旧影集', x: 0.08, y: 0.8, w: 0.84, h: 0.12 },
          ],
        },
      ],
    });
    const elements = album.layout?.[0].elements ?? [];
    expect(elements.filter((element) => element.kind === 'photo')).toHaveLength(1);
    expect(elements.some((element) => element.id === 'cover-kicker')).toBe(true);
    expect(elements.some((element) => element.id === 'cover-theme')).toBe(true);
    const titles = elements.filter((element) => element.role === 'title');
    expect(titles).toHaveLength(1);
    expect(titles[0].text).toBe('旧影集');
  });

  it('用户删光封面文字后再次读取只保留刊名，不会塞回默认文字', () => {
    const seeded = normalizeAlbumRecord({ ...baseAlbum });
    const cleared = normalizeAlbumRecord({
      ...seeded,
      coverTextsSeeded: true,
      layout: [{ id: 'cover', elements: [{ id: 'cover-photo', kind: 'photo', photoId: 'p1', x: 0, y: 0, w: 1, h: 1 }] }],
    });
    const texts = (cleared.layout?.[0].elements ?? []).filter((element) => element.kind === 'text');
    expect(texts).toHaveLength(1);
    expect(texts[0].id).toBe('cover-title');
    expect(texts[0].text).toBe('旧影集');
  });

  it('书名空白时使用统一临时名', () => {
    expect(albumTitle('  ')).toBe('未命名影集');
    expect(normalizeAlbumRecord({ ...baseAlbum, title: '   ' }).title).toBe('未命名影集');
  });

  it('书脊文字可增删、可留空，非法槽位降级为自定义', () => {
    const texts = normalizeSpineTexts([
      { id: 'one', slot: 'author', text: '张三' },
      { id: 'two', slot: 'issue', text: '', fontFamily: 'sans' },
      { id: 'three', slot: 'nope', text: '自定义一行' },
    ]);
    expect(texts.map((entry) => entry.slot)).toEqual(['author', 'issue', 'custom']);
    expect(texts[1].text).toBe('');
    expect(texts[1].fontFamily).toBe('sans');
    expect(defaultSpineTexts()).toHaveLength(3);
  });
});

describe('封面多区域调色', () => {
  it('未改动时每个区域都取版式预设颜色', () => {
    expect(resolveCoverRegionColors({ coverPreset: 'travel', coverColor: null, coverColors: null })).toEqual({
      base: '#e6dfcd',
      band: '#5f6b52',
    });
    expect(resolveCoverRegionColors({ coverPreset: 'academic', coverColor: null, coverColors: null })).toEqual({
      base: '#16283a',
      lower: '#2c3444',
    });
    expect(resolveCoverRegionColors({ coverPreset: 'minimal', coverColor: null, coverColors: null })).toEqual({
      base: '#dfe9f1',
    });
  });

  it('只改选中的区域，其他区域保持预设颜色', () => {
    expect(
      resolveCoverRegionColors({
        coverPreset: 'travel',
        coverColor: null,
        coverColors: { 'travel:band': '#123456' },
      }),
    ).toEqual({ base: '#e6dfcd', band: '#123456' });
    expect(
      resolveCoverRegionColors({
        coverPreset: 'lifestyle',
        coverColor: null,
        coverColors: { 'lifestyle:base': '#abcdef' },
      }),
    ).toEqual({ base: '#abcdef', band: '#c8703f' });
  });

  it('旧版单一 coverColor 仍作为底色，新版区域键优先', () => {
    expect(resolveCoverRegionColors({ coverPreset: 'bw', coverColor: '#333333', coverColors: null })).toEqual({
      base: '#333333',
    });
    expect(
      resolveCoverRegionColors({
        coverPreset: 'travel',
        coverColor: '#333333',
        coverColors: { 'travel:base': '#444444' },
      }).base,
    ).toBe('#444444');
  });

  it('不同版式的区域颜色互不串用', () => {
    const colors = { 'minimal:base': '#112233' };
    expect(
      resolveCoverRegionColors({ coverPreset: 'travel', coverColor: null, coverColors: colors }).base,
    ).toBe('#e6dfcd');
  });

  it('非法键名与非法颜色在归一化时丢弃，颜色统一小写', () => {
    expect(
      normalizeAlbumCoverColors({
        'travel:band': '#ABCDEF',
        base: '#AABBCC',
        'BAD KEY': '#123456',
        'travel:lower': 'red',
        'travel:base': '#12345',
      }),
    ).toEqual({ 'travel:band': '#abcdef', base: '#aabbcc' });
    expect(normalizeAlbumCoverColors({})).toBeNull();
    expect(normalizeAlbumCoverColors(null)).toBeNull();
  });
});

describe('排版文字样式字段', () => {
  it('保留并夹取字号、保留字体与颜色', () => {
    const layout = normalizeAlbumLayout([
      {
        id: 'cover',
        elements: [
          {
            id: 'title',
            kind: 'text',
            role: 'title',
            text: '书名',
            x: 0.1,
            y: 0.1,
            w: 0.8,
            h: 0.2,
            fontSize: 99,
            fontFamily: 'sans',
            color: '#123456',
          },
        ],
      },
    ]);
    expect(layout?.[0].elements[0].fontSize).toBe(20);
    expect(layout?.[0].elements[0].fontFamily).toBe('sans');
    expect(layout?.[0].elements[0].color).toBe('#123456');
  });

  it('非法字号与字体被丢弃，不写入数据', () => {
    const layout = normalizeAlbumLayout([
      {
        id: 'cover',
        elements: [
          { id: 't', kind: 'text', role: 'body', text: '正文', x: 0.1, y: 0.1, w: 0.8, h: 0.2, fontSize: -5, fontFamily: 'mono' },
        ],
      },
    ]);
    expect(layout?.[0].elements[0].fontSize).toBeUndefined();
    expect(layout?.[0].elements[0].fontFamily).toBeUndefined();
  });
});
