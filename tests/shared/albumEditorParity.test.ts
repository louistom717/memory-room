import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  PAGE_RATIO_VALUES,
  buildAlbumPages,
  fitPhotoBoxAnchored,
  layoutTextBlocks,
  normalizePageRatio,
  textFontSize,
} from '../../src/shared/albumLayout.ts';
import { containRect } from '../../src/shared/fit.ts';
import type { Album, AlbumLayoutPage, AlbumPageRatio, Photo } from '../../src/shared/types.ts';

const editor = readFileSync(new URL('../../src/client/pages/AlbumEditor.tsx', import.meta.url), 'utf8');
const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');
const pdf = readFileSync(new URL('../../src/server/media/pdf.ts', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

const RATIOS: AlbumPageRatio[] = ['portrait', 'square', 'landscape'];
const EPS = 1e-9;

function ruleBody(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`))?.[1] ?? '';
}

function photo(id: string, width: number, height: number): Photo {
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
    takenAt: '2025-08-01T10:00:00',
    takenAtSource: 'exif',
    importedAt: '2025-08-01T10:00:00',
    width,
    height,
    fileSize: 1,
    hash: `sha256:${id}`,
    mimeType: 'image/jpeg',
    accentColor: '#888888',
    deletedAt: null,
  };
}

const PHOTOS = [
  photo('wide', 1600, 900),
  photo('tall', 900, 1600),
  photo('square', 1200, 1200),
  photo('pano', 2400, 800),
];
const byId = new Map(PHOTOS.map((p) => [p.id, p]));

/** 同一份排版数据：贴边、居中、满版、极端宽幅都覆盖，文字含标题与正文。 */
const LAYOUT: AlbumLayoutPage[] = [
  {
    id: 'p1',
    elements: [
      { id: 'cover-photo', kind: 'photo', photoId: 'pano', x: 0, y: 0, w: 1, h: 1 },
      { id: 'cover-title', kind: 'text', text: '一致性的影集', role: 'title', x: 0.08, y: 0.68, w: 0.84, h: 0.16 },
    ],
  },
  {
    id: 'p2',
    elements: [
      { id: 'p2-wide', kind: 'photo', photoId: 'wide', x: 0, y: 0.05, w: 0.9, h: 0.55 },
      { id: 'p2-tall', kind: 'photo', photoId: 'tall', x: 0.18, y: 0.16, w: 0.5, h: 0.7 },
      { id: 'p2-square', kind: 'photo', photoId: 'square', x: 0.55, y: 0.62, w: 0.4, h: 0.3 },
      { id: 'p2-text', kind: 'text', text: '正文说明', role: 'body', x: 0.1, y: 0.82, w: 0.8, h: 0.1, fontSize: 3.4 },
    ],
  },
  {
    id: 'p3',
    elements: [
      { id: 'p3-text', kind: 'text', text: '只有文字的一页', role: 'body', x: 0.12, y: 0.4, w: 0.76, h: 0.2 },
    ],
  },
];

function albumFor(ratio: AlbumPageRatio): Album {
  return {
    id: 'album-parity',
    title: '一致性的影集',
    coverPhotoId: 'pano',
    photoIds: PHOTOS.map((p) => p.id),
    stylePreset: 'editorial',
    typography: { titleFont: 'serif', bodyPosition: 'bottom', bodySize: 'md' },
    layout: LAYOUT,
    pageRatio: ratio,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    lastExportAt: null,
  };
}

/** 编辑器实际使用的几何：boxOf 里的同一个调用，带同一份页面比例。 */
function editorBox(el: AlbumLayoutPage['elements'][number], ratio: AlbumPageRatio) {
  const p = el.kind === 'photo' && el.photoId ? byId.get(el.photoId) : undefined;
  if (!p) return { x: el.x, y: el.y, w: el.w, h: el.h };
  return fitPhotoBoxAnchored(el, p.width / p.height, PAGE_RATIO_VALUES[ratio]);
}

describe.each(RATIOS)('编辑器与阅读页 / PDF 几何逐项一致（%s）', (ratio) => {
  const pageRatio = PAGE_RATIO_VALUES[ratio];
  const pages = buildAlbumPages({ album: albumFor(ratio), photos: PHOTOS, notes: [] });

  it('照片框的位置与尺寸和编辑器完全相同', () => {
    LAYOUT.forEach((layoutPage, index) => {
      const photoEls = layoutPage.elements.filter((el) => el.kind === 'photo' && el.photoId);
      const blocks = pages[index].blocks;
      expect(blocks).toHaveLength(photoEls.length);
      photoEls.forEach((el, i) => {
        const expected = editorBox(el, ratio);
        const block = blocks[i];
        expect(block.photoId).toBe(el.photoId);
        expect(block.x).toBeCloseTo(expected.x, 12);
        expect(block.y).toBeCloseTo(expected.y, 12);
        expect(block.w).toBeCloseTo(expected.w, 12);
        expect(block.h).toBeCloseTo(expected.h, 12);
      });
    });
  });

  it('照片画面宽高比等于导入原图：既不裁切也不拉伸', () => {
    LAYOUT.forEach((layoutPage, index) => {
      for (const block of pages[index].blocks) {
        const p = byId.get(block.photoId)!;
        // 归一化坐标 w 相对页宽、h 相对页高，画面真实比例必须乘回页面比例
        expect((block.w * pageRatio) / block.h).toBeCloseTo(p.width / p.height, 9);
        // 框不越出页面，也不越出用户在编辑器里画的原始框
        const el = layoutPage.elements.find((item) => item.kind === 'photo' && item.photoId === block.photoId)!;
        expect(block.x).toBeGreaterThanOrEqual(el.x - EPS);
        expect(block.y).toBeGreaterThanOrEqual(el.y - EPS);
        expect(block.x + block.w).toBeLessThanOrEqual(el.x + el.w + EPS);
        expect(block.y + block.h).toBeLessThanOrEqual(el.y + el.h + EPS);
        expect(block.x).toBeGreaterThanOrEqual(-EPS);
        expect(block.y).toBeGreaterThanOrEqual(-EPS);
        expect(block.x + block.w).toBeLessThanOrEqual(1 + EPS);
        expect(block.y + block.h).toBeLessThanOrEqual(1 + EPS);
      }
    });
  });

  it('PDF 的 containRect 在共享框上不再二次收缩，即没有裁切', () => {
    const W = ratio === 'landscape' ? 297 : 210;
    const H = ratio === 'portrait' ? 297 : 210;
    for (const page of pages) {
      for (const block of page.blocks) {
        const p = byId.get(block.photoId)!;
        const box = { width: block.w * W, height: block.h * H };
        const placed = containRect({ width: p.width, height: p.height }, box);
        expect(placed.x).toBeCloseTo(0, 6);
        expect(placed.y).toBeCloseTo(0, 6);
        expect(placed.width).toBeCloseTo(box.width, 6);
        expect(placed.height).toBeCloseTo(box.height, 6);
      }
    }
  });

  it('文字框位置、尺寸、字号与版式元素一致，阅读页与 PDF 同一字号', () => {
    LAYOUT.forEach((layoutPage, index) => {
      const textEls = layoutPage.elements.filter((el) => el.kind === 'text' && el.text?.trim());
      const blocks = pages[index].textBlocks ?? [];
      expect(blocks).toHaveLength(textEls.length);
      textEls.forEach((el, i) => {
        const block = blocks[i];
        expect(block.id).toBe(el.id);
        expect(block.x).toBeCloseTo(el.x, 12);
        expect(block.y).toBeCloseTo(el.y, 12);
        expect(block.w).toBeCloseTo(el.w, 12);
        expect(block.h).toBeCloseTo(el.h, 12);
        expect(block.role).toBe(el.role);
        // 编辑器 / 阅读页 / PDF 都经过 textFontSize，此处保证三端取到同一个数
        const editorSize = textFontSize({ role: el.role ?? 'body', fontSize: el.fontSize });
        expect(textFontSize(block)).toBe(editorSize);
        // 阅读页与编辑器都用 cqw（页面宽度的百分比），PDF 换算成页宽的同一比例
        expect((textFontSize(block) / 100) * 210).toBeCloseTo((editorSize / 100) * 210, 9);
      });
    });
  });

  it('重复收框幂等：把输出再交给同一函数不会继续缩小', () => {
    for (const page of pages) {
      for (const block of page.blocks) {
        const p = byId.get(block.photoId)!;
        const again = fitPhotoBoxAnchored(block, p.width / p.height, pageRatio);
        expect(again.x).toBeCloseTo(block.x, 12);
        expect(again.y).toBeCloseTo(block.y, 12);
        expect(again.w).toBeCloseTo(block.w, 12);
        expect(again.h).toBeCloseTo(block.h, 12);
      }
    }
  });
});

describe('页面比例确实参与换算，防止退回“当成正方形”的老问题', () => {
  const el = { id: 'x', kind: 'photo' as const, photoId: 'wide', x: 0.1, y: 0.1, w: 0.8, h: 0.8 };
  const aspect = 1600 / 900;

  it('竖版 / 横版页面按各自页形收框，结果与方形页不同', () => {
    const square = fitPhotoBoxAnchored(el, aspect, PAGE_RATIO_VALUES.square);
    const portrait = fitPhotoBoxAnchored(el, aspect, PAGE_RATIO_VALUES.portrait);
    const landscape = fitPhotoBoxAnchored(el, aspect, PAGE_RATIO_VALUES.landscape);
    expect(square.w / square.h).toBeCloseTo(aspect, 9);
    expect(portrait.w / portrait.h).toBeCloseTo(aspect / PAGE_RATIO_VALUES.portrait, 9);
    expect(landscape.w / landscape.h).toBeCloseTo(aspect / PAGE_RATIO_VALUES.landscape, 9);
    // 回归保护：同样的原始框在竖版 / 横版下收出的高度不同，不能再当成同一个正方形
    expect([portrait.w, portrait.h]).not.toEqual([square.w, square.h]);
    expect([landscape.w, landscape.h]).not.toEqual([square.w, square.h]);
    expect(portrait.h).not.toBeCloseTo(square.h, 6);
    expect(landscape.h).not.toBeCloseTo(square.h, 6);
  });

  it('沿用旧的方形假设会让竖版页面画面比例失真（回归保护）', () => {
    const naive = fitPhotoBoxAnchored(el, aspect); // 默认 pageRatio = 1
    const displayed = (naive.w * PAGE_RATIO_VALUES.portrait) / naive.h;
    expect(displayed).not.toBeCloseTo(aspect, 3);
  });
});

describe('三端实现不许漂移', () => {
  it('编辑器与共享排版函数都把页面比例带进 fitPhotoBoxAnchored', () => {
    expect(editor).toContain('const pageRatioValue = PAGE_RATIO_VALUES[pageRatio];');
    expect(editor).toContain('fitPhotoBoxAnchored(element, photo.width / photo.height, pageRatioValue)');
    expect(editor).toContain('resizePhotoBoxAnchored(');
    expect(editor).toContain('resize.pageRatio');
    expect(editor).toContain(
      'scalePhotoBox(resize.box, resize.aspect, deltaW, deltaH, undefined, resize.pageRatio, true)',
    );

    const layout = readFileSync(new URL('../../src/shared/albumLayout.ts', import.meta.url), 'utf8');
    expect(layout).toContain('const pageRatio = PAGE_RATIO_VALUES[normalizePageRatio(album.pageRatio)];');
    expect(layout).toContain('fitPhotoBoxAnchored(block, photo.width / photo.height, pageRatio)');
    expect(layout).toContain('export const SPINE_GAP_MM = ');
  });

  it('编辑器、阅读页、PDF 都不裁切照片', () => {
    // 编辑画布里的照片框已经是画面本身，用 contain 完整显示
    expect(ruleBody('.layout-el img')).toMatch(/object-fit:\s*contain/);
    expect(ruleBody('.layout-el img')).not.toMatch(/object-fit:\s*cover/);
    expect(ruleBody('.reader-photo img')).toMatch(/object-fit:\s*contain/);
    expect(pdf).toContain('containRect(');

    // 阅读页与编辑器都直接用原图，不经过缩略图重编码
    expect(reader).toContain('/media/original/${block.photoId}');
    expect(editor).toContain('/media/original/${element.photoId}');
  });

  it('阅读页与编辑器使用同一套百分比定位与 cqw 字号，PDF 用同样的页宽比例', () => {
    expect(reader).toContain('left: `${block.x * 100}%`');
    expect(reader).toContain('top: `${block.y * 100}%`');
    expect(reader).toContain('width: `${block.w * 100}%`');
    expect(reader).toContain('height: `${block.h * 100}%`');
    expect(reader).toContain('fontSize: `${textFontSize(block)}cqw`');
    expect(editor).toContain('left: `${box.x * 100}%`');
    expect(editor).toContain('top: `${box.y * 100}%`');
    expect(editor).toContain('width: `${box.w * 100}%`');
    expect(editor).toContain('height: `${box.h * 100}%`');
    expect(editor).toContain('})}cqw`');
    expect(pdf).toContain('const size = (textFontSize(tb) / 100) * W;');
  });

  it('三端都用 normalizePageRatio 归一化页面比例', () => {
    expect(editor).toContain('normalizePageRatio');
    expect(reader).toContain('normalizePageRatio(album.pageRatio)');
    expect(pdf).toContain('normalizePageRatio(album.pageRatio)');
    expect(normalizePageRatio('landscape')).toBe('landscape');
  });
});

describe('编辑器加载已有影集不触发 Hooks 顺序错误（白屏回归）', () => {
  it('所有 Hook 都在「加载中」提前返回之前调用', () => {
    const loadingReturn = editor.indexOf('if (isEdit && albumQuery.isLoading)');
    expect(loadingReturn).toBeGreaterThan(-1);
    // 旧实现把封面预览的 useMemo 放在提前返回之后：首屏 loading 少调用一个 Hook，
    // 数据到达后多调用一个，React 抛 "Rendered more hooks than during the previous render"，整页白屏。
    const hooks = [...editor.matchAll(/\buse(?:State|Effect|Ref|Memo|Callback|Query|QueryClient|Navigate|Params|App)\(/g)];
    expect(hooks.length).toBeGreaterThan(0);
    const afterReturn = hooks.filter((match) => (match.index ?? 0) > loadingReturn).map((match) => match[0]);
    expect(afterReturn).toEqual([]);
  });

  it('封面预览文字块在提前返回之前就算好，供三处预览共用', () => {
    const loadingReturn = editor.indexOf('if (isEdit && albumQuery.isLoading)');
    expect(editor.indexOf('const coverPreviewBlocks = useMemo(')).toBeLessThan(loadingReturn);
  });
});

describe('封面预览与成品共用同一套渲染', () => {
  const shelf = readFileSync(new URL('../../src/client/pages/AlbumsPage.tsx', import.meta.url), 'utf8');
  const coverComponent = readFileSync(
    new URL('../../src/client/components/AlbumCover.tsx', import.meta.url),
    'utf8',
  );
  const layoutSource = readFileSync(new URL('../../src/shared/albumLayout.ts', import.meta.url), 'utf8');

  it('编辑器预览与成品都把同一份封面文字块交给 AlbumCover', () => {
    // 预览不再走预设默认文字，而是与书架/阅读器/PDF 同一份排版文字块
    expect(editor).toContain('layoutTextBlocks(coverPage ? coverPage.elements : defaultCoverBlocks(coverPreset, title))');
    // 主预览、版式缩略图、生成步骤预览三处都用同一份文字块
    expect(editor.match(/textBlocks=\{coverPreviewBlocks\}/g)).toHaveLength(3);
    expect(editor).toContain('themeColors={resolvedCoverColors}');
    expect(editor).toContain('typography={typo}');
    expect(shelf).toContain('layoutTextBlocks(cover.elements)');
    expect(reader).toContain('textBlocks={page.textBlocks}');
    expect(pdf).toContain('buildAlbumPages(');
  });

  it('文字块转换只实现一份，书架不再各自拼装', () => {
    expect(layoutSource.match(/export function layoutTextBlocks/g)).toHaveLength(1);
    expect(layoutSource.match(/const textBlocks = layoutTextBlocks\(layoutPage\.elements\);/g)).toHaveLength(1);
    expect(shelf).not.toContain(".filter((element) => element.kind === 'text'");
  });

  it('竖版 / 方形 / 横版三种画幅下文字块完全相同，渲染不按画幅分支', () => {
    const expected = layoutTextBlocks(LAYOUT[0].elements);
    for (const ratio of RATIOS) {
      const pages = buildAlbumPages({ album: albumFor(ratio), photos: PHOTOS, notes: [] });
      expect(pages[0].textBlocks).toEqual(expected);
    }
    // AlbumCover 只用画幅决定容器比例，文字层与画幅无关
    expect(coverComponent).toContain('...(pageRatio ? { aspectRatio: pageRatioCss(pageRatio) } : {})');
    expect(coverComponent).not.toMatch(/pageRatio\s*===/);
    expect(coverComponent).not.toMatch(/ratio-(portrait|square|landscape)/);
  });

  it('加粗与分段字体在预览、书架、阅读器、PDF 之间保持一致', () => {
    const coverPage: AlbumLayoutPage = {
      id: 'cover',
      elements: [
        {
          id: 'cover-title',
          kind: 'text',
          role: 'title',
          text: '加粗标题',
          bold: true,
          x: 0.1,
          y: 0.2,
          w: 0.8,
          h: 0.1,
          fontRuns: [{ start: 0, end: 2, fontFamily: 'sans' }],
        },
      ],
    };
    const blocks = layoutTextBlocks(coverPage.elements);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].text).toBe('加粗标题');
    expect(blocks[0].bold).toBe(true);
    expect(blocks[0].fontRuns?.[0]).toMatchObject({ start: 0, end: 2, fontFamily: 'sans' });
    for (const ratio of RATIOS) {
      const pages = buildAlbumPages({
        album: { ...albumFor(ratio), layout: [coverPage] },
        photos: PHOTOS,
        notes: [],
      });
      expect(pages[0].textBlocks).toEqual(blocks);
    }
  });
});
