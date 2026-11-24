import { describe, expect, it } from 'vitest';
import {
  STYLE_PRESETS,
  TEXT_BOX_DEFAULT_HEIGHT,
  TEXT_BOX_MAX_HEIGHT,
  TEXT_BOX_MIN_HEIGHT,
  applyBoldToRange,
  applyFontToRange,
  boldAt,
  buildAlbumPages,
  clampPosition,
  clampTextBoxHeight,
  defaultLayoutFor,
  fitPhotoBox,
  layoutTextBlocks,
  normalizeAlbumLayout,
  normalizeFontRuns,
  noteTextByPhoto,
  planPhotoPlacement,
  findFreeBox,
  resizePhotoBoxAnchored,
  retargetFontRuns,
  scalePhotoBox,
  textFlow,
  textFlowStyle,
  textSegments,
  trimTextWithRuns,
} from '../../src/shared/albumLayout.ts';
import type { Album, AlbumLayoutPage, Note, Photo } from '../../src/shared/types.ts';

function photo(id: string, takenAt: string): Photo {
  return {
    id,
    originalName: `${id}.jpg`,
    originalPath: `originals/${id}.jpg`,
    thumbPath: `thumbs/${id}_640.webp`,
    thumbs: {
      '240': `thumbs/${id}_240.webp`,
      '640': `thumbs/${id}_640.webp`,
      '1600': `thumbs/${id}_1600.webp`,
    },
    takenAt,
    takenAtSource: 'exif',
    importedAt: takenAt,
    width: 100,
    height: 100,
    fileSize: 1,
    hash: `sha256:${id}`,
    mimeType: 'image/jpeg',
    accentColor: '#888888',
    deletedAt: null,
  };
}

function note(id: string, text: string, photoIds: string[]): Note {
  return {
    id,
    text,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    photoIds,
    sourceModule: 'album',
    calendarReminder: null,
  };
}

const photos = [photo('a', '2025-08-01T10:00:00'), photo('b', '2025-08-02T10:00:00'), photo('c', '2025-08-03T10:00:00')];

function album(stylePreset: Album['stylePreset']): Album {
  return {
    id: 'album-1',
    title: '测试影集',
    coverPhotoId: 'c',
    photoIds: ['a', 'b', 'c'],
    stylePreset,
    typography: { titleFont: 'serif', bodyPosition: 'bottom', bodySize: 'md' },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    lastExportAt: null,
  };
}

describe('共享影集版式', () => {
  it('四套预设都生成封面，并按照片顺序分页', () => {
    for (const style of Object.keys(STYLE_PRESETS) as Album['stylePreset'][]) {
      const pages = buildAlbumPages({ album: album(style), photos, notes: [] });
      expect(pages[0].kind).toBe('cover');
      expect(pages[0].blocks[0].photoId).toBe('c');
      expect(pages[0].title).toBe('测试影集');
      const photoPages = pages.filter((p) => p.kind === 'photos');
      expect(photoPages.length).toBe(Math.ceil(3 / STYLE_PRESETS[style].photosPerPage));
      const rendered = photoPages.flatMap((p) => p.blocks.map((b) => b.photoId));
      expect(rendered).toEqual(['a', 'b', 'c']);
      for (const page of photoPages) {
        expect(page.blocks.length).toBeLessThanOrEqual(STYLE_PRESETS[style].photosPerPage);
        for (const block of page.blocks) {
          expect(block.w).toBeGreaterThan(0);
          expect(block.h).toBeGreaterThan(0);
          expect(block.x + block.w).toBeLessThanOrEqual(1.0001);
          expect(block.y + block.h).toBeLessThanOrEqual(1.0001);
        }
      }
    }
  });

  it('includeNotes 为 false 时不带随笔正文，为 true 时按照片合并多条随笔', () => {
    const notes = [note('n1', '第一句', ['a']), note('n2', '第二句', ['a', 'b'])];

    const withNotes = buildAlbumPages({ album: album('editorial'), photos, notes });
    expect(withNotes[1].blocks[0].noteText).toBe('第一句\n第二句');

    const withoutNotes = buildAlbumPages({ album: album('editorial'), photos, notes, includeNotes: false });
    expect(withoutNotes[1].blocks[0].noteText).toBeUndefined();

    const map = noteTextByPhoto(notes);
    expect(map.get('b')).toBe('第二句');
    expect(map.get('c')).toBeUndefined();
  });

  it('照片被删除后自动跳过，不影响其余页序', () => {
    const remaining = photos.filter((p) => p.id !== 'b');
    const pages = buildAlbumPages({ album: album('cinema'), photos: remaining, notes: [] });
    const rendered = pages.filter((p) => p.kind === 'photos').flatMap((p) => p.blocks.map((b) => b.photoId));
    expect(rendered).toEqual(['a', 'c']);
  });
});

describe('影集自由排版', () => {
  const fivePhotos = ['a', 'b', 'c', 'd', 'e'].map((id, index) => photo(id, `2025-08-0${index + 1}T10:00:00`));

  it('初始排版包含封面照片和可拖动的标题，内页按风格张数分页', () => {
    const layout = defaultLayoutFor({
      title: '测试影集',
      coverPhotoId: 'c',
      photoIds: fivePhotos.map((p) => p.id),
      stylePreset: 'diary',
    });
    expect(layout[0].elements.some((el) => el.kind === 'photo' && el.photoId === 'c')).toBe(true);
    const titleEl = layout[0].elements.find((el) => el.role === 'title');
    expect(titleEl?.text).toBe('测试影集');
    expect(layout).toHaveLength(1 + Math.ceil(fivePhotos.length / STYLE_PRESETS.diary.photosPerPage));
    const photoCount = layout
      .slice(1)
      .flatMap((page) => page.elements)
      .filter((el) => el.kind === 'photo').length;
    expect(photoCount).toBe(fivePhotos.length);
    for (const page of layout) {
      for (const el of page.elements) {
        expect(el.x).toBeGreaterThanOrEqual(0);
        expect(el.y).toBeGreaterThanOrEqual(0);
        expect(el.x + el.w).toBeLessThanOrEqual(1.0001);
        expect(el.y + el.h).toBeLessThanOrEqual(1.0001);
      }
    }
  });

  it('自定义排版可一页多图，也可只放文字不放照片', () => {
    const layout: AlbumLayoutPage[] = [
      {
        id: 'p1',
        elements: [
          { id: 'cover-photo', kind: 'photo', photoId: 'a', x: 0.1, y: 0.1, w: 0.8, h: 0.5 },
          { id: 'cover-title', kind: 'text', text: '封面标题', role: 'title', x: 0.1, y: 0.7, w: 0.8, h: 0.2 },
        ],
      },
      {
        id: 'p2',
        elements: [
          { id: 'p2-a', kind: 'photo', photoId: 'b', x: 0.05, y: 0.05, w: 0.42, h: 0.4 },
          { id: 'p2-b', kind: 'photo', photoId: 'c', x: 0.52, y: 0.05, w: 0.42, h: 0.4 },
          { id: 'p2-text', kind: 'text', text: '两行\n文字', role: 'body', x: 0.1, y: 0.6, w: 0.8, h: 0.2 },
        ],
      },
      {
        id: 'p3',
        elements: [
          { id: 'p3-text', kind: 'text', text: '只有文字的一页', role: 'body', x: 0.12, y: 0.4, w: 0.76, h: 0.2 },
        ],
      },
    ];
    const pages = buildAlbumPages({
      album: { ...album('editorial'), layout },
      photos: fivePhotos,
      notes: [],
    });
    expect(pages).toHaveLength(3);
    expect(pages[1].blocks.map((b) => b.photoId)).toEqual(['b', 'c']);
    expect(pages[2].blocks).toHaveLength(0);
    expect(pages[2].textBlocks?.map((t) => t.text)).toEqual(['只有文字的一页']);
    expect(pages[0].textBlocks?.[0].role).toBe('title');
  });

  it('normalizeAlbumLayout 保留照片越界位置，文字仍夹回页面内，并丢弃无效元素', () => {
    const result = normalizeAlbumLayout([
      {
        id: 'p1',
        elements: [
          { id: 'e1', kind: 'photo', photoId: 'a', x: -0.5, y: 0.95, w: 0.5, h: 0.3 },
          { id: 'e2', kind: 'photo', x: 0.1, y: 0.1, w: 0.2, h: 0.2 },
          { id: 'e3', kind: 'unknown', x: 0, y: 0, w: 0.2, h: 0.2 },
          { id: 'e4', kind: 'text', text: '文字', role: 'body', x: 0.9, y: 0.9, w: 0.4, h: 0.4 },
        ],
      },
    ]);
    expect(result).not.toBeNull();
    expect(result![0].elements).toHaveLength(2);
    const photoEl = result![0].elements[0];
    // 照片可以越出页边，但至少留 15% 在页内，拖不丢
    expect(photoEl.x).toBeCloseTo(-0.35, 6);
    expect(photoEl.y).toBeCloseTo(0.85, 6);
    expect(photoEl.w).toBe(0.5);
    const textEl = result![0].elements[1];
    expect(textEl.x).toBeCloseTo(0.6, 6);
    expect(textEl.y).toBeCloseTo(0.6, 6);
    expect(textEl.text).toBe('文字');
  });

  it('文字颜色随排版保存，并在渲染页透传；非法颜色被丢弃', () => {
    const layout = normalizeAlbumLayout([
      {
        id: 'p1',
        elements: [
          { id: 't1', kind: 'text', text: '带颜色', role: 'body', color: '#b03a2e', x: 0.1, y: 0.1, w: 0.5, h: 0.2 },
          { id: 't2', kind: 'text', text: '颜色非法', role: 'body', color: 'red;display:none', x: 0.1, y: 0.4, w: 0.5, h: 0.2 },
        ],
      },
    ]);
    expect(layout).not.toBeNull();
    expect(layout![0].elements[0].color).toBe('#b03a2e');
    expect(layout![0].elements[1].color).toBeUndefined();

    const pages = buildAlbumPages({
      album: { ...album('editorial'), layout: layout! },
      photos,
      notes: [],
    });
    expect(pages[0].textBlocks?.[0].color).toBe('#b03a2e');
    expect(pages[0].textBlocks?.[1].color).toBeUndefined();
  });

  it('加粗随排版保存，并在渲染页透传；false/非布尔值不写入', () => {
    const layout = normalizeAlbumLayout([
      {
        id: 'p1',
        elements: [
          { id: 't1', kind: 'text', text: '粗体', role: 'body', bold: true, x: 0.1, y: 0.1, w: 0.5, h: 0.2 },
          { id: 't2', kind: 'text', text: '常规', role: 'body', bold: false, x: 0.1, y: 0.4, w: 0.5, h: 0.2 },
        ],
      },
    ]);
    expect(layout![0].elements[0].bold).toBe(true);
    expect(layout![0].elements[1].bold).toBeUndefined();

    const pages = buildAlbumPages({
      album: { ...album('editorial'), layout: layout! },
      photos,
      notes: [],
    });
    expect(pages[0].textBlocks?.[0].bold).toBe(true);
    expect(pages[0].textBlocks?.[1].bold).toBe(false);
  });

  it('normalizeAlbumLayout 对非数组返回 null', () => {
    expect(normalizeAlbumLayout(null)).toBeNull();
    expect(normalizeAlbumLayout({ pages: [] })).toBeNull();
  });

  it('text 元素保留合法文字渐变并把颜色小写化', () => {
    const layout = normalizeAlbumLayout([
      {
        id: 'page-1',
        elements: [
          {
            id: 't1',
            kind: 'text',
            x: 0.1,
            y: 0.1,
            w: 0.6,
            h: 0.2,
            text: '你好',
            colorGradient: { from: '#FFFFFF', to: '#123ABC', direction: 'to-bottom' },
          },
        ],
      },
    ]);
    expect(layout?.[0].elements[0].colorGradient).toEqual({
      from: '#ffffff',
      to: '#123abc',
      direction: 'to-bottom',
    });
    expect(layoutTextBlocks(layout![0].elements)[0].colorGradient).toEqual({
      from: '#ffffff',
      to: '#123abc',
      direction: 'to-bottom',
    });
  });

  it('非法渐变在读入时丢弃，旧文字元素不会凭空多出 colorGradient', () => {
    const layout = normalizeAlbumLayout([
      {
        id: 'page-1',
        elements: [
          {
            id: 'bad',
            kind: 'text',
            x: 0.1,
            y: 0.1,
            w: 0.6,
            h: 0.2,
            text: '坏渐变',
            colorGradient: { from: '#ffffff', to: 'red', direction: 'to-right' },
          },
          {
            id: 'odd',
            kind: 'text',
            x: 0.1,
            y: 0.4,
            w: 0.6,
            h: 0.2,
            text: '方向非法',
            colorGradient: { from: '#ffffff', to: '#000000', direction: 'sideways' },
          },
          { id: 'old', kind: 'text', x: 0.1, y: 0.7, w: 0.6, h: 0.2, text: '旧数据' },
        ],
      },
    ]);
    const elements = layout![0].elements;
    expect('colorGradient' in elements[0]).toBe(false);
    expect('colorGradient' in elements[1]).toBe(false);
    expect('colorGradient' in elements[2]).toBe(false);
    // 转成渲染块时同样不产生该键，避免四处渲染凭空多出渐变
    for (const block of layoutTextBlocks(elements)) {
      expect('colorGradient' in block).toBe(false);
    }
  });

  it('clampPosition 不让元素移出页面', () => {
    expect(clampPosition(-1, -1, 0.5, 0.5)).toEqual({ x: 0, y: 0 });
    expect(clampPosition(0.9, 0.9, 0.5, 0.5)).toEqual({ x: 0.5, y: 0.5 });
  });

  it('照片可以越出页边，但仍保留一小截在页内', () => {
    expect(clampPosition(-0.4, -0.6, 0.5, 0.5, true)).toEqual({ x: -0.35, y: -0.35 });
    expect(clampPosition(2, 2, 0.5, 0.5, true)).toEqual({ x: 0.85, y: 0.85 });
    // 大于整页的照片也能放在页外
    expect(clampPosition(-0.6, -0.6, 1.6, 1.6, true)).toEqual({ x: -0.6, y: -0.6 });
  });

  it('fitPhotoBox 把元素框收成照片比例，边界就是画面边界', () => {
    // 横图：宽占满，上下居中，可拖动边界收窄到画面
    const landscape = fitPhotoBox({ x: 0.1, y: 0.1, w: 0.8, h: 0.8 }, 2);
    expect(landscape.x).toBeCloseTo(0.1, 6);
    expect(landscape.w).toBeCloseTo(0.8, 6);
    expect(landscape.h).toBeCloseTo(0.4, 6);
    expect(landscape.y).toBeCloseTo(0.3, 6);

    // 竖图：高占满，左右居中
    const portrait = fitPhotoBox({ x: 0.1, y: 0.1, w: 0.8, h: 0.8 }, 0.5);
    expect(portrait.y).toBeCloseTo(0.1, 6);
    expect(portrait.h).toBeCloseTo(0.8, 6);
    expect(portrait.w).toBeCloseTo(0.4, 6);
    expect(portrait.x).toBeCloseTo(0.3, 6);

    // 非法比例不动原框，避免图片信息缺失时把元素缩成 0
    expect(fitPhotoBox({ x: 0.1, y: 0.2, w: 0.3, h: 0.4 }, 0)).toEqual({ x: 0.1, y: 0.2, w: 0.3, h: 0.4 });
  });

  it('scalePhotoBox 等比调整照片大小，并受页面边界和最小尺寸约束', () => {
    const base = { x: 0.2, y: 0.2, w: 0.4, h: 0.2 };
    const bigger = scalePhotoBox(base, 2, 0.1, 0);
    expect(bigger.x).toBeCloseTo(0.2, 6);
    expect(bigger.y).toBeCloseTo(0.2, 6);
    expect(bigger.w).toBeCloseTo(0.5, 6);
    expect(bigger.h).toBeCloseTo(0.25, 6);

    const byHeight = scalePhotoBox(base, 2, 0, 0.05);
    expect(byHeight.w).toBeCloseTo(0.5, 6);
    expect(byHeight.h).toBeCloseTo(0.25, 6);

    const smaller = scalePhotoBox(base, 2, 0, -0.05);
    expect(smaller.w).toBeCloseTo(0.3, 6);
    expect(smaller.h).toBeCloseTo(0.15, 6);

    const edge = scalePhotoBox(base, 2, 5, 0);
    expect(edge.w).toBeCloseTo(0.8, 6);
    expect(edge.y! + edge.h).toBeLessThanOrEqual(1.0001);

    const tiny = scalePhotoBox(base, 2, -5, 0, 0.08);
    expect(tiny.w).toBeCloseTo(0.08, 6);
    expect(tiny.h).toBeCloseTo(0.04, 6);
  });

  it('照片允许放大到页外；成品仍只取页内部分', () => {
    const base = { x: 0.2, y: 0.2, w: 0.4, h: 0.2 };
    const over = scalePhotoBox(base, 2, 5, 0, undefined, 1, true);
    expect(over.w).toBeCloseTo(3, 6);
    expect(over.h).toBeCloseTo(1.5, 6);

    const resized = resizePhotoBoxAnchored(base, 2, 'se', 5, 5, undefined, 1, true);
    expect(resized.w).toBeCloseTo(3, 6);

    // 不开越界时仍维持原页面边界约束
    expect(scalePhotoBox(base, 2, 5, 0)).toEqual(scalePhotoBox(base, 2, 5, 0, undefined, 1, false));
  });
});

describe('往本页加照片：自动避让', () => {
  const overlaps = (
    a: { x: number; y: number; w: number; h: number },
    b: { x: number; y: number; w: number; h: number },
  ) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  it('空页面落在左上角', () => {
    expect(findFreeBox([], 0.56, 0.42)).toEqual({ x: 0, y: 0 });
  });

  it('已有照片时落到空白处且不与任何照片重叠', () => {
    const obstacles = [{ x: 0, y: 0, w: 0.56, h: 0.42 }];
    const slot = findFreeBox(obstacles, 0.56, 0.42);
    expect(slot).not.toBeNull();
    expect(obstacles.some((o) => overlaps({ ...slot!, w: 0.56, h: 0.42 }, o))).toBe(false);
  });

  it('整页被占满时返回 null，交给界面叠放并提示', () => {
    expect(findFreeBox([{ x: 0, y: 0, w: 1, h: 1 }], 0.56, 0.42)).toBeNull();
    // 只剩一条窄边放不下时也算满页
    expect(findFreeBox([{ x: 0, y: 0, w: 0.9, h: 0.9 }], 0.56, 0.42)).toBeNull();
    // 下方仍有一整行空位时继续自动落位
    expect(findFreeBox([{ x: 0, y: 0, w: 0.9, h: 0.5 }], 0.56, 0.42)).not.toBeNull();
  });
});

describe('加照片：完整展示且不重叠', () => {
  it('空页面按原图比例给出完整落在页内的框', () => {
    const slot = planPhotoPlacement([], 1.5, 0.75);
    expect(slot).not.toBeNull();
    expect(slot!.x).toBe(0);
    expect(slot!.y).toBe(0);
    expect(slot!.w).toBeLessThanOrEqual(1);
    expect(slot!.h).toBeLessThanOrEqual(1);
    // 视觉宽高比 = (w/h) * 页面比例，应与原图一致
    expect((slot!.w / slot!.h) * 0.75).toBeCloseTo(1.5, 6);
  });

  it('竖长照片压到页高以内，比例仍然正确', () => {
    const slot = planPhotoPlacement([], 0.3, 0.75);
    expect(slot).not.toBeNull();
    expect(slot!.h).toBeLessThanOrEqual(0.92 + 1e-9);
    expect((slot!.w / slot!.h) * 0.75).toBeCloseTo(0.3, 6);
  });

  it('避免与已有照片和文字框重叠', () => {
    const obstacles = [
      { x: 0, y: 0, w: 0.6, h: 0.5 },
      { x: 0.6, y: 0, w: 0.4, h: 0.5 },
    ];
    const slot = planPhotoPlacement(obstacles, 1.2, 0.75);
    expect(slot).not.toBeNull();
    for (const obstacle of obstacles) {
      const overlapX = slot!.x < obstacle.x + obstacle.w && obstacle.x < slot!.x + slot!.w;
      const overlapY = slot!.y < obstacle.y + obstacle.h && obstacle.y < slot!.y + slot!.h;
      expect(overlapX && overlapY).toBe(false);
    }
  });

  it('整页占满时返回 null，由界面提示而不是叠放', () => {
    expect(planPhotoPlacement([{ x: 0, y: 0, w: 1, h: 1 }], 1, 0.75)).toBeNull();
    expect(
      planPhotoPlacement(
        [
          { x: 0, y: 0, w: 1, h: 0.5 },
          { x: 0, y: 0.5, w: 1, h: 0.5 },
        ],
        1,
        0.75,
      ),
    ).toBeNull();
  });
});

describe('块内分段字体', () => {
  it('normalizeFontRuns 裁剪越界、丢弃非法字体并消除重叠', () => {
    expect(normalizeFontRuns(null, 5)).toBeUndefined();
    expect(normalizeFontRuns([], 5)).toBeUndefined();
    expect(
      normalizeFontRuns(
        [
          { start: 0, end: 3, fontFamily: 'kaiti' },
          { start: 2, end: 9, fontFamily: 'songti' },
          { start: 1, end: 2, fontFamily: '不存在;color:red' },
        ],
        5,
      ),
    ).toEqual([
      { start: 0, end: 3, fontFamily: 'kaiti' },
      { start: 3, end: 5, fontFamily: 'songti' },
    ]);
  });

  it('在选区上套用字体会切开原有分段，区间外不受影响', () => {
    const text = '春夏秋冬';
    const first = applyFontToRange(text, undefined, 0, 4, 'kaiti');
    expect(first).toEqual([{ start: 0, end: 4, fontFamily: 'kaiti' }]);
    const second = applyFontToRange(text, first, 1, 3, 'songti');
    expect(second).toEqual([
      { start: 0, end: 1, fontFamily: 'kaiti' },
      { start: 1, end: 3, fontFamily: 'songti' },
      { start: 3, end: 4, fontFamily: 'kaiti' },
    ]);
  });

  it('在选区上加粗只改选中段，并保留段内已有字体', () => {
    const text = '春夏秋冬';
    const runs = applyFontToRange(text, undefined, 0, 4, 'kaiti');
    const bolded = applyBoldToRange(text, runs, 1, 3, true);
    expect(bolded).toEqual([
      { start: 0, end: 1, fontFamily: 'kaiti' },
      { start: 1, end: 3, fontFamily: 'kaiti', bold: true },
      { start: 3, end: 4, fontFamily: 'kaiti' },
    ]);
    // 再取消加粗：仍只影响这一段，字体保持
    expect(applyBoldToRange(text, bolded, 1, 3, false)).toEqual([
      { start: 0, end: 1, fontFamily: 'kaiti' },
      { start: 1, end: 3, fontFamily: 'kaiti', bold: false },
      { start: 3, end: 4, fontFamily: 'kaiti' },
    ]);
  });

  it('boldAt 按分段覆盖取字重，未覆盖时跟随块级加粗', () => {
    const runs = [{ start: 1, end: 3, bold: true }];
    expect(boldAt('春夏秋冬', runs, 0, false)).toBe(false);
    expect(boldAt('春夏秋冬', runs, 1, false)).toBe(true);
    expect(boldAt('春夏秋冬', runs, 3, true)).toBe(true);
    expect(boldAt('春夏秋冬', undefined, 2, true)).toBe(true);
  });

  it('normalizeFontRuns 接受只带加粗的分段，并允许字体与加粗同时存在', () => {
    expect(
      normalizeFontRuns(
        [
          { start: 0, end: 2, bold: true },
          { start: 2, end: 4, fontFamily: 'kaiti', bold: false },
          { start: 4, end: 4, bold: true },
        ],
        4,
      ),
    ).toEqual([
      { start: 0, end: 2, bold: true },
      { start: 2, end: 4, fontFamily: 'kaiti', bold: false },
    ]);
  });

  it('文本编辑后分段跟着移动，编辑区内的分段被丢弃', () => {
    const runs = [
      { start: 0, end: 2, fontFamily: 'kaiti' },
      { start: 4, end: 6, fontFamily: 'songti' },
    ];
    // 在前面插入两个字：两段都右移
    expect(retargetFontRuns('甲乙丙丁戊己', '前缀甲乙丙丁戊己', runs)).toEqual([
      { start: 2, end: 4, fontFamily: 'kaiti' },
      { start: 6, end: 8, fontFamily: 'songti' },
    ]);
    // 在第二段前插入一个字：前一段保留，后一段整体右移
    expect(retargetFontRuns('甲乙丙丁戊己', '甲乙丙丁X戊己', runs)).toEqual([
      { start: 0, end: 2, fontFamily: 'kaiti' },
      { start: 5, end: 7, fontFamily: 'songti' },
    ]);
    // 编辑第一段内部：第一段被丢弃，第二段位置不变
    expect(retargetFontRuns('甲乙丙丁戊己', '甲X乙丙丁戊己', runs)).toEqual([
      { start: 5, end: 7, fontFamily: 'songti' },
    ]);
    expect(retargetFontRuns('甲乙', '甲乙', undefined)).toBeUndefined();
  });

  it('textSegments 用分段切出连续文本，未覆盖部分沿用块字体', () => {
    expect(textSegments('甲乙丙丁', [{ start: 1, end: 3, fontFamily: 'kaiti' }])).toEqual([
      { start: 0, end: 1, text: '甲' },
      { start: 1, end: 3, text: '乙丙', fontFamily: 'kaiti' },
      { start: 3, end: 4, text: '丁' },
    ]);
  });

  it('trimTextWithRuns 去掉首尾空白时把分段一起平移', () => {
    const result = trimTextWithRuns('  甲乙丙  ', [{ start: 2, end: 4, fontFamily: 'kaiti' }]);
    expect(result.text).toBe('甲乙丙');
    expect(result.fontRuns).toEqual([{ start: 0, end: 2, fontFamily: 'kaiti' }]);
  });

  it('排版渲染页透传裁剪后的分段字体，旧数据没有分段时保持 undefined', () => {
    const layout = normalizeAlbumLayout([
      {
        id: 'p1',
        elements: [
          {
            id: 't1',
            kind: 'text',
            text: ' 甲乙丙 ',
            role: 'body',
            fontRuns: [{ start: 1, end: 2, fontFamily: 'kaiti' }],
            x: 0.1,
            y: 0.1,
            w: 0.5,
            h: 0.2,
          },
          { id: 't2', kind: 'text', text: '旧数据', role: 'body', x: 0.1, y: 0.4, w: 0.5, h: 0.2 },
        ],
      },
    ]);
    // 归一化保留原始文本下标，渲染分页时才随 trim 平移
    expect(layout![0].elements[0].fontRuns).toEqual([{ start: 1, end: 2, fontFamily: 'kaiti' }]);
    expect(layout![0].elements[1].fontRuns).toBeUndefined();

    const pages = buildAlbumPages({ album: { ...album('editorial'), layout: layout! }, photos, notes: [] });
    expect(pages[0].textBlocks?.[0].text).toBe('甲乙丙');
    expect(pages[0].textBlocks?.[0].fontRuns).toEqual([{ start: 0, end: 1, fontFamily: 'kaiti' }]);
    expect(pages[0].textBlocks?.[1].fontRuns).toBeUndefined();
  });
});

describe('文字内容框高度', () => {
  it('拖拽位移直接加到起始高度上，越界时夹在可读区间', () => {
    expect(clampTextBoxHeight(TEXT_BOX_DEFAULT_HEIGHT, 40)).toBe(TEXT_BOX_DEFAULT_HEIGHT + 40);
    expect(clampTextBoxHeight(TEXT_BOX_DEFAULT_HEIGHT, -20)).toBe(TEXT_BOX_DEFAULT_HEIGHT - 20);
    expect(clampTextBoxHeight(80, -500)).toBe(TEXT_BOX_MIN_HEIGHT);
    expect(clampTextBoxHeight(80, 5000)).toBe(TEXT_BOX_MAX_HEIGHT);
    expect(clampTextBoxHeight(Number.NaN, Number.NaN)).toBe(TEXT_BOX_DEFAULT_HEIGHT);
    expect(clampTextBoxHeight(90.4, 10.2)).toBe(101);
  });
});

describe('文字排列：写作方向与横竖排', () => {
  it('缺省与非法值回落到从左到右、横排、上对齐', () => {
    expect(textFlow(null)).toEqual({ direction: 'ltr', orientation: 'horizontal', verticalAlign: 'top' });
    expect(
      textFlow({
        textDirection: 'up' as never,
        textOrientation: 'flat' as never,
        textVerticalAlign: 'middle' as never,
      }),
    ).toEqual({ direction: 'ltr', orientation: 'horizontal', verticalAlign: 'top' });
  });

  it('四种组合各有对应的 writing-mode、direction 与对齐', () => {
    expect(textFlowStyle({ direction: 'ltr', orientation: 'horizontal', verticalAlign: 'top' })).toEqual({
      writingMode: 'horizontal-tb',
      direction: 'ltr',
      textAlign: 'left',
    });
    expect(textFlowStyle({ direction: 'rtl', orientation: 'horizontal', verticalAlign: 'top' })).toEqual({
      writingMode: 'horizontal-tb',
      direction: 'rtl',
      textAlign: 'right',
    });
    // 竖排：从左到右时列向右生长，从右到左时列向左生长
    expect(textFlowStyle({ direction: 'ltr', orientation: 'vertical', verticalAlign: 'top' })).toEqual({
      writingMode: 'vertical-lr',
      direction: 'ltr',
      textAlign: 'start',
    });
    expect(textFlowStyle({ direction: 'rtl', orientation: 'vertical', verticalAlign: 'top' })).toEqual({
      writingMode: 'vertical-rl',
      direction: 'rtl',
      textAlign: 'start',
    });
  });

  it('下对齐在横排推到底部，在竖排把每列贴到底边', () => {
    expect(textFlowStyle({ direction: 'ltr', orientation: 'horizontal', verticalAlign: 'bottom' })).toEqual({
      writingMode: 'horizontal-tb',
      direction: 'ltr',
      textAlign: 'left',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'flex-end',
    });
    expect(textFlowStyle({ direction: 'rtl', orientation: 'vertical', verticalAlign: 'bottom' })).toEqual({
      writingMode: 'vertical-rl',
      direction: 'rtl',
      textAlign: 'end',
    });
  });
});
