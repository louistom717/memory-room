import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PAGE_RATIO_VALUES, buildAlbumPages } from '../../src/shared/albumLayout.ts';
import type { Photo } from '../../src/shared/types.ts';

const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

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

const albumBase = {
  title: '贴边测试',
  stylePreset: 'editorial' as const,
  typography: { titleFont: 'serif' as const, bodyPosition: 'bottom' as const, bodySize: 'md' as const },
  photoIds: ['wide'],
  coverPhotoId: 'wide',
};

describe('照片贴住页边：块就是画面本身', () => {
  it('照片块按原图比例收紧，四边都不再留隐形内边', () => {
    const pages = buildAlbumPages({
      album: {
        ...albumBase,
        layout: [
          {
            id: 'p1',
            elements: [{ id: 'el', kind: 'photo', photoId: 'wide', x: 0, y: 0, w: 1, h: 1 }],
          },
        ],
      },
      photos: [photo('wide', 1600, 900)],
      notes: [],
    });
    const block = pages[0].blocks[0];
    // 旧数据没有 pageRatio，默认竖版；画面比例要把页面比例乘回去
    expect((block.w * PAGE_RATIO_VALUES.portrait) / block.h).toBeCloseTo(1600 / 900, 6);
    expect(block.x).toBeCloseTo(0, 6);
    expect(block.x + block.w).toBeCloseTo(1, 6);
    expect(block.y).toBeCloseTo(0, 6);
  });

  it('竖构图照片可以贴住上下页边，横构图可以贴住左右页边', () => {
    const pages = buildAlbumPages({
      album: {
        ...albumBase,
        layout: [
          {
            id: 'p1',
            elements: [
              { id: 'top', kind: 'photo', photoId: 'tall', x: 0.1, y: 0, w: 0.5, h: 1 },
              { id: 'bottom', kind: 'photo', photoId: 'tall', x: 0.4, y: 0.5, w: 0.5, h: 0.5 },
              { id: 'left', kind: 'photo', photoId: 'wide', x: 0, y: 0.2, w: 1, h: 0.5 },
              { id: 'right', kind: 'photo', photoId: 'wide', x: 0.5, y: 0.2, w: 0.5, h: 0.5 },
            ],
          },
        ],
      },
      photos: [photo('tall', 900, 1600), photo('wide', 1600, 900)],
      notes: [],
    });
    const [top, bottom, left, right] = pages[0].blocks;
    expect(top.y).toBeCloseTo(0, 6);
    expect(bottom.y + bottom.h).toBeCloseTo(1, 6);
    expect(left.x).toBeCloseTo(0, 6);
    expect(right.x + right.w).toBeCloseTo(1, 6);
    expect((top.w * PAGE_RATIO_VALUES.portrait) / top.h).toBeCloseTo(900 / 1600, 6);
    expect((left.w * PAGE_RATIO_VALUES.portrait) / left.h).toBeCloseTo(1600 / 900, 6);
  });

  it('渲染时照片完整放入自身框，绝不裁切', () => {
    expect(css).toMatch(/\.reader-photo img \{[^}]*object-fit: contain/);
    expect(css).toMatch(/\.layout-el img \{[^}]*object-fit: contain/);
    expect(css).not.toMatch(/\.layout-el img \{[^}]*object-fit: cover/);
    expect(css).toMatch(/\.reader-photo \{[^}]*padding: 0[^}]*border: 0/);
  });
});
