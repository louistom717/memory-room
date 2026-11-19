import { describe, expect, it } from 'vitest';
import { SPINE_GAP_MM } from '../../src/shared/albumLayout.ts';
import { buildPdfSheets } from '../../src/server/media/pdf.ts';
import type { AlbumPage } from '../../src/shared/albumLayout.ts';

const W = 210;
const H = 297;
const GAP = SPINE_GAP_MM;

function page(number: number): AlbumPage {
  return {
    kind: number === 1 ? 'cover' : 'photos',
    pageNumber: number,
    blocks: [],
    captionY: 0.86,
  };
}

describe('PDF 双页版面重排', () => {
  it('书脊间隙是一个统一的小常量', () => {
    expect(SPINE_GAP_MM).toBeGreaterThan(0);
    expect(SPINE_GAP_MM).toBeLessThan(10);
  });

  it('没有页面时不生成纸张', () => {
    expect(buildPdfSheets([], W, H, GAP)).toEqual([]);
  });

  it('封面单独一张竖版纸，不加书脊间隙', () => {
    const sheets = buildPdfSheets([page(1)], W, H, GAP);
    expect(sheets).toHaveLength(1);
    expect(sheets[0]).toMatchObject({ width: W, height: H });
    expect(sheets[0].offsets).toEqual([0]);
    expect(sheets[0].faces.map((face) => face?.pageNumber)).toEqual([1]);
  });

  it('内页两两并排，纸张宽度是两页加书脊间隙', () => {
    const sheets = buildPdfSheets([page(1), page(2), page(3), page(4), page(5)], W, H, GAP);
    expect(sheets).toHaveLength(3);
    expect(sheets[0]).toMatchObject({ width: W, height: H });
    expect(sheets[1]).toMatchObject({ width: W * 2 + GAP, height: H });
    expect(sheets[1].offsets).toEqual([0, W + GAP]);
    // 左右两页之间正好留出间隙，右页不贴住左页
    expect(sheets[1].offsets[1] - W).toBe(GAP);
    expect(sheets[1].faces.map((face) => face?.pageNumber)).toEqual([2, 3]);
    expect(sheets[2].faces.map((face) => face?.pageNumber)).toEqual([4, 5]);
  });

  it('内页为奇数时最后一张右半留白，不丢页也不补假页', () => {
    const sheets = buildPdfSheets([page(1), page(2), page(3), page(4)], W, H, GAP);
    expect(sheets).toHaveLength(3);
    expect(sheets[2]).toMatchObject({ width: W * 2 + GAP, height: H });
    expect(sheets[2].offsets).toEqual([0, W + GAP]);
    expect(sheets[2].faces[0]?.pageNumber).toBe(4);
    expect(sheets[2].faces[1]).toBeNull();
  });

  it('间隙不改变单页画幅，页数换算也不受影响', () => {
    for (let total = 1; total <= 8; total += 1) {
      const pages = Array.from({ length: total }, (_, index) => page(index + 1));
      const sheets = buildPdfSheets(pages, W, H, GAP);
      expect(sheets).toHaveLength(1 + Math.ceil((total - 1) / 2));
      for (const sheet of sheets) {
        expect(sheet.height).toBe(H);
        // 封面是单页宽，正文纸张是两页宽加间隙
        expect(sheet.width).toBe(sheet.faces.length === 1 && sheet.faces[0]?.kind === 'cover' ? W : W * 2 + GAP);
      }
    }
  });
});
