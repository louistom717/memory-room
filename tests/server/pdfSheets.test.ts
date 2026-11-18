import { describe, expect, it } from 'vitest';
import { buildPdfSheets } from '../../src/server/media/pdf.ts';
import type { AlbumPage } from '../../src/shared/albumLayout.ts';

const W = 210;
const H = 297;

function page(number: number): AlbumPage {
  return {
    kind: number === 1 ? 'cover' : 'photos',
    pageNumber: number,
    blocks: [],
    captionY: 0.86,
  };
}

describe('PDF 双页版面重排', () => {
  it('没有页面时不生成纸张', () => {
    expect(buildPdfSheets([], W, H)).toEqual([]);
  });

  it('封面单独一张竖版纸', () => {
    const sheets = buildPdfSheets([page(1)], W, H);
    expect(sheets).toHaveLength(1);
    expect(sheets[0]).toMatchObject({ width: W, height: H });
    expect(sheets[0].faces.map((face) => face?.pageNumber)).toEqual([1]);
  });

  it('内页两两并排，纸张宽度是单页的两倍', () => {
    const sheets = buildPdfSheets([page(1), page(2), page(3), page(4), page(5)], W, H);
    expect(sheets).toHaveLength(3);
    expect(sheets[0]).toMatchObject({ width: W, height: H });
    expect(sheets[1]).toMatchObject({ width: W * 2, height: H });
    expect(sheets[1].faces.map((face) => face?.pageNumber)).toEqual([2, 3]);
    expect(sheets[2].faces.map((face) => face?.pageNumber)).toEqual([4, 5]);
  });

  it('内页为奇数时最后一张右半留白，不丢页也不补假页', () => {
    const sheets = buildPdfSheets([page(1), page(2), page(3), page(4)], W, H);
    expect(sheets).toHaveLength(3);
    expect(sheets[2]).toMatchObject({ width: W * 2, height: H });
    expect(sheets[2].faces[0]?.pageNumber).toBe(4);
    expect(sheets[2].faces[1]).toBeNull();
  });

  it('页数换算：1 张封面 + ceil(内页数 / 2)', () => {
    for (let total = 1; total <= 8; total += 1) {
      const pages = Array.from({ length: total }, (_, index) => page(index + 1));
      expect(buildPdfSheets(pages, W, H)).toHaveLength(1 + Math.ceil((total - 1) / 2));
    }
  });
});
