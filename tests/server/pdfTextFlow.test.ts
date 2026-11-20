import path from 'node:path';
import { PDFDict, PDFDocument, PDFName } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { placeTextRuns, renderAlbumPdf } from '../../src/server/media/pdf.ts';
import type { Album, TextDirection, TextOrientation } from '../../src/shared/types.ts';

const box = { boxLeft: 20, boxRight: 120, boxTop: 300, boxBottom: 100 };

describe('PDF 文字排列：落位几何', () => {
  it('横排从左到右贴左边缘，从右到左贴右边缘', () => {
    const lineWidth = (line: string) => line.length * 10;
    const ltr = placeTextRuns({
      lines: ['ab'],
      chars: [],
      vertical: false,
      rtl: false,
      valign: 'top',
      size: 10,
      lineWidth,
      ...box,
    });
    expect(ltr).toEqual([{ text: 'ab', x: 20, y: 289 }]);

    const rtl = placeTextRuns({
      lines: ['ab'],
      chars: [],
      vertical: false,
      rtl: true,
      valign: 'top',
      size: 10,
      lineWidth,
      ...box,
    });
    expect(rtl).toEqual([{ text: 'ab', x: 100, y: 289 }]);
  });

  it('横排超出文本框下沿的整行不落位', () => {
    const runs = placeTextRuns({
      lines: ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '甲', '乙', '丙', '丁'],
      chars: [],
      vertical: false,
      rtl: false,
      valign: 'top',
      size: 10,
      lineWidth: () => 10,
      ...box,
    });
    for (const run of runs) expect(run.y).toBeGreaterThanOrEqual(box.boxBottom);
    expect(runs.length).toBeLessThan(14);
  });

  it('竖排逐字向下成列，列按写作方向生长', () => {
    const narrow = { ...box, boxTop: 300, boxBottom: 270 };
    const ltr = placeTextRuns({
      lines: [],
      chars: ['一', '二', '三', '四'],
      vertical: true,
      rtl: false,
      valign: 'top',
      size: 10,
      lineWidth: () => 10,
      ...narrow,
    });
    // 每列两字：第一列贴左，第二列向右 13.5pt
    expect(ltr.map((run) => run.text)).toEqual(['一', '二', '三', '四']);
    expect(ltr[0].x).toBeCloseTo(20.8, 6);
    expect(ltr[1].x).toBeCloseTo(20.8, 6);
    expect(ltr[0].y).toBeCloseTo(290, 6);
    expect(ltr[1].y).toBeCloseTo(278.5, 6);
    expect(ltr[2].x).toBeCloseTo(34.3, 6);
    expect(ltr[3].y).toBeCloseTo(278.5, 6);

    const rtl = placeTextRuns({
      lines: [],
      chars: ['一', '二', '三', '四'],
      vertical: true,
      rtl: true,
      valign: 'top',
      size: 10,
      lineWidth: () => 10,
      ...narrow,
    });
    expect(rtl[0].x).toBe(111);
    expect(rtl[2].x).toBe(97.5);
    expect(rtl[0].y).toBe(290);
  });

  it('下对齐时横排整段贴底、竖排每列贴底', () => {
    const horizontal = placeTextRuns({
      lines: ['第一行', '第二行'],
      chars: [],
      vertical: false,
      rtl: false,
      valign: 'bottom',
      size: 10,
      lineWidth: () => 30,
      ...box,
    });
    expect(horizontal).toHaveLength(2);
    // 两行共 20pt（行距 16），末行基线仍在框内且整体靠下
    expect(horizontal[1].y).toBeGreaterThan(box.boxBottom);
    expect(horizontal[0].y).toBeCloseTo(horizontal[1].y + 16, 6);
    expect(horizontal[0].y).toBeLessThan(box.boxTop);

    const vertical = placeTextRuns({
      lines: [],
      chars: ['一', '二', '三', '四'],
      vertical: true,
      rtl: false,
      valign: 'bottom',
      size: 10,
      lineWidth: () => 10,
      boxLeft: 20,
      boxRight: 120,
      boxTop: 300,
      boxBottom: 270,
    });
    // 列内两字，整体贴到 270 的底边
    expect(vertical[1].y).toBeCloseTo(270 + 0.15 * 10, 6);
    expect(vertical[0].y).toBeCloseTo(vertical[1].y + 11.5, 6);
  });

  it('竖排超出文本框宽度的列不落位', () => {
    const runs = placeTextRuns({
      lines: [],
      chars: ['一', '二', '三', '四', '五'],
      vertical: true,
      rtl: false,
      valign: 'top',
      size: 10,
      lineWidth: () => 10,
      boxLeft: 20,
      boxRight: 40,
      boxTop: 300,
      boxBottom: 270,
    });
    expect(runs.map((run) => run.text)).toEqual(['一', '二']);
  });
});

function sampleAlbum(direction: TextDirection, orientation: TextOrientation): Album {
  return {
    id: `album-${direction}-${orientation}`,
    title: '文字排列',
    coverPhotoId: null,
    photoIds: [],
    stylePreset: 'editorial',
    typography: {
      titleFont: 'serif',
      bodyPosition: 'bottom',
      bodySize: 'md',
      textDirection: direction,
      textOrientation: orientation,
    },
    layout: [
      {
        id: 'page-1',
        template: 'free',
        elements: [
          {
            id: 'text-1',
            kind: 'text',
            x: 0.1,
            y: 0.2,
            w: 0.8,
            h: 0.4,
            text: '风从海上来，影集成书。',
            role: 'body',
            fontFamily: 'serif',
            fontSize: 6,
          },
        ],
      },
    ],
    pageRatio: 'portrait',
    coverPreset: 'minimal',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    lastExportAt: null,
  };
}

describe('PDF 块内分段字体', () => {
  it('同一文本块的多段字体分别嵌入，加粗与竖排也能导出', async () => {
    const album = sampleAlbum('ltr', 'vertical');
    const element = album.layout![0].elements[0];
    element.text = '风从海上来影集';
    element.bold = true;
    element.fontRuns = [
      { start: 0, end: 3, fontFamily: 'kaiti' },
      { start: 3, end: 6, fontFamily: 'songti' },
    ];
    const bytes = await renderAlbumPdf({
      album,
      photos: [],
      notes: [],
      includeNotes: false,
      pagePreset: 'a4',
      photosDir: path.resolve('.'),
    });
    expect(Buffer.from(bytes).toString('latin1').startsWith('%PDF-')).toBe(true);
    const parsed = await PDFDocument.load(bytes);
    expect(parsed.getPageCount()).toBe(1);
    const resources = parsed.getPage(0).node.Resources();
    const fonts = resources?.lookup(PDFName.of('Font'), PDFDict);
    // 至少嵌入了块字体之外的分段字体
    expect(fonts?.keys().length ?? 0).toBeGreaterThanOrEqual(2);
  });
});

describe('PDF 文字排列：四种组合都能导出', () => {
  const combos: [TextDirection, TextOrientation][] = [
    ['ltr', 'horizontal'],
    ['rtl', 'horizontal'],
    ['ltr', 'vertical'],
    ['rtl', 'vertical'],
  ];

  it.each(combos)('%s + %s 生成有效 PDF', async (direction, orientation) => {
    const bytes = await renderAlbumPdf({
      album: sampleAlbum(direction, orientation),
      photos: [],
      notes: [],
      includeNotes: false,
      pagePreset: 'a4',
      photosDir: path.resolve('.'),
    });
    expect(Buffer.from(bytes).toString('latin1').startsWith('%PDF-')).toBe(true);
    const parsed = await PDFDocument.load(bytes);
    expect(parsed.getPageCount()).toBe(1);
  });
});
