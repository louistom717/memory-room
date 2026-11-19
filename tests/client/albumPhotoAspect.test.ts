import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PAGE_RATIOS, buildAlbumPages, pageRatioCss, spreadRatioCss } from '../../src/shared/albumLayout.ts';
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
  it('页面比例改变页面形状，但照片块的宽高比始终等于原图', () => {
    for (const ratio of Object.keys(PAGE_RATIOS) as AlbumPageRatio[]) {
      const block = pagesFor(ratio)[0].blocks[0];
      expect(block.w / block.h).toBeCloseTo(1600 / 1200, 6);
      // 只是形状不同：三种页面比例各自算出的版心尺寸不同
      expect(pageRatioCss(ratio)).not.toBe('');
    }
    expect(new Set((Object.keys(PAGE_RATIOS) as AlbumPageRatio[]).map((key) => pageRatioCss(key))).size).toBe(3);
  });

  it('三种页面比例下照片块的位置与大小完全一致，比例不会反过来挤压照片', () => {
    const boxes = (['portrait', 'square', 'landscape'] as AlbumPageRatio[]).map((ratio) => {
      const block = pagesFor(ratio)[0].blocks[0];
      return [block.x, block.y, block.w, block.h].map((value) => value.toFixed(6));
    });
    expect(boxes[1]).toEqual(boxes[0]);
    expect(boxes[2]).toEqual(boxes[0]);
  });

  it('双页摊平只改变页面容器的比例，不改变内页照片', () => {
    expect(spreadRatioCss('portrait')).toBe('420 / 297');
    expect(spreadRatioCss('square')).toBe('2 / 1');
    expect(spreadRatioCss('landscape')).toBe('594 / 210');
    expect(reader).toContain('aspectRatio: spreadRatioCss(album.pageRatio)');
    // 阅读页不给照片写固定宽高，照片块由共享排版按原比例算好后直接落位
    expect(reader).toContain('left: `${block.x * 100}%`');
    expect(reader).toContain('width: `${block.w * 100}%`');
    expect(reader).not.toContain('objectFit');
  });

  it('编辑器里的照片元素也按原图比例收框，拖拽不会把照片拉变形', () => {
    expect(editor).toContain('fitPhotoBox(element, photo.width / photo.height)');
    expect(editor).toContain('const box = boxOf(element);');
    expect(editor).toContain('scalePhotoBox(resize.box, resize.aspect, deltaW, deltaH)');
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
    // 编辑画布内的照片框已按原比例收紧，可以铺满自身框
    expect(ruleBody('.layout-el img')).toMatch(/object-fit:\s*cover/);
  });
});
