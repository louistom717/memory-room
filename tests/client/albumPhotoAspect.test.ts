import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PAGE_RATIOS, PAGE_RATIO_VALUES, buildAlbumPages, pageRatioCss } from '../../src/shared/albumLayout.ts';
import type { AlbumPageRatio, Photo } from '../../src/shared/types.ts';

const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');
const editor = readFileSync(new URL('../../src/client/pages/AlbumEditor.tsx', import.meta.url), 'utf8');
const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');
const pdf = readFileSync(new URL('../../src/server/media/pdf.ts', import.meta.url), 'utf8');

function ruleBody(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`))?.[1] ?? '';
}

function photo(id: string, width: number, height: number): Photo {
  return {
    id,
    fileName: `${id}.jpg`,
    width,
    height,
    bytes: 1024,
    mime: 'image/jpeg',
    takenAt: null,
    importedAt: '2026-01-01T00:00:00.000Z',
    camera: null,
    lens: null,
    hash: id,
    thumbReady: true,
    hasThumb: true,
  } as unknown as Photo;
}

const photo4x3 = photo('p43', 1600, 1200);

function pagesFor(ratio: AlbumPageRatio) {
  const album = {
    title: '比例测试',
    stylePreset: 'editorial' as const,
    typography: { titleFont: 'serif' as const, bodyPosition: 'bottom' as const, bodySize: 'md' as const },
    photoIds: [photo4x3.id],
    coverPhotoId: photo4x3.id,
    pageRatio: ratio,
    layout: [
      {
        id: 'p1',
        template: 'free' as const,
        elements: [{ id: 'el', kind: 'photo' as const, photoId: photo4x3.id, x: 0.1, y: 0.1, w: 0.8, h: 0.8 }],
      },
    ],
  };
  return buildAlbumPages({ album, photos: [photo4x3], notes: [] });
}

describe('照片保持导入比例：各种版式都不裁不拉', () => {
  it('页面比例改变页面形状，但照片画面宽高比始终等于原图', () => {
    for (const ratio of Object.keys(PAGE_RATIOS) as AlbumPageRatio[]) {
      const block = pagesFor(ratio)[0].blocks[0];
      // 归一化框的宽高比要乘回页面比例，才是画面上真实的照片比例
      expect((block.w * PAGE_RATIO_VALUES[ratio]) / block.h).toBeCloseTo(1600 / 1200, 6);
      // 只是形状不同：三种页面比例各自算出的版心尺寸不同
      expect(pageRatioCss(ratio)).not.toBe('');
    }
    expect(new Set((Object.keys(PAGE_RATIOS) as AlbumPageRatio[]).map((key) => pageRatioCss(key))).size).toBe(3);
  });

  it('同一元素框按各自页形收框：方形页等于原图比例，竖版 / 横版按页面比例换算', () => {
    const [portrait, square, landscape] = (['portrait', 'square', 'landscape'] as AlbumPageRatio[]).map(
      (ratio) => pagesFor(ratio)[0].blocks[0],
    );
    expect(square.w / square.h).toBeCloseTo(1600 / 1200, 6);
    expect(portrait.w / portrait.h).toBeCloseTo((1600 / 1200) / PAGE_RATIO_VALUES.portrait, 6);
    expect(landscape.w / landscape.h).toBeCloseTo((1600 / 1200) / PAGE_RATIO_VALUES.landscape, 6);
    // 回归保护：同样的原始框在竖版 / 横版下收出的高度不同，不能再当成同一个正方形
    expect([portrait.w, portrait.h]).not.toEqual([square.w, square.h]);
    expect([landscape.w, landscape.h]).not.toEqual([square.w, square.h]);
    expect(portrait.h).not.toBeCloseTo(square.h, 6);
    expect(landscape.h).not.toBeCloseTo(square.h, 6);
  });

  it('单页阅读器按页面比例铺页，不改变内页照片', () => {
    expect(reader).toContain('aspectRatio: pageRatioCss(album.pageRatio)');
    // 阅读页不给照片写固定宽高，照片块由共享排版按原比例算好后直接落位
    expect(reader).toContain('left: `${block.x * 100}%`');
    expect(reader).toContain('width: `${block.w * 100}%`');
    expect(reader).not.toContain('objectFit');
  });

  it('编辑器里的照片元素也按原图比例收框，拖拽不会把照片拉变形', () => {
    expect(editor).toContain('fitPhotoBoxAnchored(element, photo.width / photo.height, pageRatioValue)');
    expect(editor).toContain('const box = boxOf(element);');
    expect(editor).toContain(
      'scalePhotoBox(resize.box, resize.aspect, deltaW, deltaH, undefined, resize.pageRatio, true)',
    );
  });

  it('PDF 用等比放入而不是裁切', () => {
    expect(pdf).toContain('containRect(');
    expect(pdf).toContain('// 等比缩放完整放入版心：不裁切任何边缘，照片保持导入时的比例。');
  });
});

describe('封面主体照片不裁切', () => {
  it('封面照片用 contain 完整显示，留白由版式底色承接', () => {
    const body = ruleBody('.album-cover-art .cover-subject');
    expect(body).toMatch(/object-fit:\s*contain/);
    expect(body).toMatch(/object-position:\s*center/);
    expect(body).not.toMatch(/object-fit:\s*cover/);
  });

  it('内页照片也用 contain 完整显示，不做任何裁切', () => {
    expect(ruleBody('.reader-photo img')).toMatch(/object-fit:\s*contain/);
    expect(ruleBody('.reader-photo img')).toMatch(/object-position:\s*center/);
    expect(ruleBody('.reader-photo img')).not.toMatch(/object-fit:\s*cover/);
    // 编辑画布与阅读页、PDF 一致：框已按原比例收紧，照片完整放入不裁切
    expect(ruleBody('.layout-el img')).toMatch(/object-fit:\s*contain/);
    expect(ruleBody('.layout-el img')).not.toMatch(/object-fit:\s*cover/);
  });
});
