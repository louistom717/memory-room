import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import sharp from 'sharp';
import {
  bodyFontMm,
  buildAlbumPages,
  PAGE_PRESETS,
  STYLE_PRESETS,
  type AlbumPage,
  type PagePreset,
} from '../../shared/albumLayout.ts';
import type { Album, Note, Photo } from '../../shared/types.ts';
import { containRect } from '../../shared/fit.ts';
import { StoreError } from '../store/store.ts';

const MM = 2.834645669;
const FONT_DIR = path.resolve(process.env.MEMORY_FONT_DIR || path.join(process.cwd(), 'public', 'fonts'));

interface FontCache {
  serif: Buffer | null;
  sans: Buffer | null;
}

let fontCache: FontCache | null = null;

async function loadFonts(): Promise<FontCache> {
  if (fontCache) return fontCache;
  const read = async (name: string): Promise<Buffer | null> => {
    try {
      return await readFile(path.join(FONT_DIR, name));
    } catch {
      return null;
    }
  };
  fontCache = {
    serif: (await read('NotoSerifSC-Regular.otf')) ?? (await read('NotoSerifSC-Regular.ttf')),
    sans: (await read('NotoSansSC-Regular.otf')) ?? (await read('NotoSansSC-Regular.ttf')),
  };
  return fontCache;
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  const paragraphs = text.split(/\r?\n/);
  const headForbidden = /^[，。、；：？！）》」』】…—,.;:?!)\]}]$/;

  for (const paragraph of paragraphs) {
    const trimmed = paragraph.replace(/\s+$/g, '');
    if (!trimmed) {
      lines.push('');
      continue;
    }
    let current = '';
    const chars = Array.from(trimmed);
    for (let i = 0; i < chars.length; i += 1) {
      const ch = chars[i];
      const candidate = current + ch;
      if (font.widthOfTextAtSize(candidate, size) > maxWidth && current.length > 0) {
        if (headForbidden.test(ch)) {
          current = candidate;
          continue;
        }
        lines.push(current);
        current = ch === ' ' ? '' : ch;
      } else {
        current = candidate;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

interface PdfSheet {
  width: number;
  height: number;
  /** 一张纸上的书页：封面只有一页，内页为左右两页（右侧可为空） */
  faces: (AlbumPage | null)[];
}

/**
 * 按阅读时的双页版面重排：封面单独一张竖版纸，
 * 之后的书页两两并排，纸张宽度是单页的两倍。
 */
export function buildPdfSheets(pages: AlbumPage[], pageW: number, pageH: number): PdfSheet[] {
  if (pages.length === 0) return [];
  const sheets: PdfSheet[] = [{ width: pageW, height: pageH, faces: [pages[0]] }];
  for (let index = 1; index < pages.length; index += 2) {
    sheets.push({
      width: pageW * 2,
      height: pageH,
      faces: [pages[index], pages[index + 1] ?? null],
    });
  }
  return sheets;
}

interface RenderInput {
  album: Album;
  photos: Photo[];
  notes: Note[];
  includeNotes: boolean;
  pagePreset: PagePreset;
  photosDir: string;
}

export async function renderAlbumPdf(input: RenderInput): Promise<Uint8Array> {
  const { album, photos, notes, includeNotes, pagePreset, photosDir } = input;
  const fonts = await loadFonts();
  const style = STYLE_PRESETS[album.stylePreset];

  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);

  // fontkit 对 Noto CJK 的 CFF 子集化会抛 RangeError，这里整字体嵌入；
  // 只嵌入实际使用的一款字体（标题与正文共用），避免无谓的体积翻倍。
  const chosenFont =
    album.typography.titleFont === 'sans' ? fonts.sans ?? fonts.serif : fonts.serif ?? fonts.sans;
  if (!chosenFont) {
    throw new StoreError('FONT_MISSING', '缺少中文字体文件（public/fonts），无法生成 PDF', 500);
  }
  const titleFont = await doc.embedFont(chosenFont, { subset: false });
  const bodyFont = titleFont;

  const dims = PAGE_PRESETS[pagePreset];
  const W = dims.widthMm * MM;
  const H = dims.heightMm * MM;
  const pages = buildAlbumPages({ album, photos, notes, includeNotes });
  const photoById = new Map(photos.map((p) => [p.id, p]));
  const imageCache = new Map<string, PDFImage>();

  const loadImage = async (photoId: string): Promise<PDFImage | null> => {
    const cached = imageCache.get(photoId);
    if (cached) return cached;
    const photo = photoById.get(photoId);
    if (!photo) return null;
    const source = path.join(photosDir, ...photo.thumbs['1600'].split('/'));
    try {
      // 先读成 Buffer 再交给 sharp：直接传文件路径会让 libvips 一直占用文件句柄，
      // 在 Windows 上会导致删照片/删数据目录时报 EBUSY。
      const input = await readFile(source);
      const jpeg = await sharp(input).jpeg({ quality: 82 }).toBuffer();
      const image = await doc.embedJpg(jpeg);
      imageCache.set(photoId, image);
      return image;
    } catch {
      return null;
    }
  };

  const bodySize = bodyFontMm(album.typography.bodySize) * MM;
  const ink = hexToRgb(style.ink);
  const bg = hexToRgb(style.background);
  const sheets = buildPdfSheets(pages, W, H);

  /** 把一页书页画进版面的某半边；左页从 0 起，右页从单页宽度起。 */
  const drawFace = async (page: PDFPage, spec: AlbumPage | null, originX: number): Promise<void> => {
    page.drawRectangle({ x: originX, y: 0, width: W, height: H, color: rgb(bg.r, bg.g, bg.b) });
    if (!spec) return;

    // 自由排版时标题是可选中的文字元素，避免再画一遍默认封面标题。
    if (spec.kind === 'cover' && spec.title && !spec.textBlocks?.length) {
      const titleSize = Math.min(28 * MM, (W / Math.max(spec.title.length, 1)) * 1.6);
      const titleLines = wrapText(spec.title, titleFont, titleSize, W * 0.82);
      let ty = H * (1 - 0.1);
      for (const line of titleLines) {
        const width = titleFont.widthOfTextAtSize(line, titleSize);
        page.drawText(line, {
          x: originX + (W - width) / 2,
          y: ty,
          size: titleSize,
          font: titleFont,
          color: rgb(ink.r, ink.g, ink.b),
        });
        ty -= titleSize * 1.35;
      }
    }

    for (const block of spec.blocks) {
      const image = await loadImage(block.photoId);
      if (!image) continue;
      const boxX = originX + block.x * W;
      const boxY = H - (block.y + block.h) * H;
      const boxW = block.w * W;
      const boxH = block.h * H;
      // 等比缩放完整放入版心：不裁切任何边缘，照片保持导入时的比例。
      const placed = containRect(
        { width: image.width, height: image.height },
        { width: boxW, height: boxH },
      );
      page.drawImage(image, {
        x: boxX + placed.x,
        y: boxY + placed.y,
        width: placed.width,
        height: placed.height,
      });
    }

    // 自由排版里的文字元素：按各自的框与角色绘制。
    for (const tb of spec.textBlocks ?? []) {
      const isTitle = tb.role === 'title';
      const font = isTitle ? titleFont : bodyFont;
      const size = isTitle ? 8 * MM : bodySize;
      const lines = wrapText(tb.text, font, size, tb.w * W);
      const textInk = tb.color ? hexToRgb(tb.color) : ink;
      let ty = H - tb.y * H - size;
      for (const line of lines) {
        if (ty < 0) break;
        page.drawText(line, {
          x: originX + tb.x * W,
          y: ty,
          size,
          font,
          color: rgb(textInk.r, textInk.g, textInk.b),
        });
        ty -= size * 1.45;
      }
    }

    if (includeNotes) {
      const texts: string[] = [];
      if (spec.kind === 'cover' && spec.title) texts.push('');
      for (const block of spec.blocks) {
        if (block.noteText?.trim()) texts.push(block.noteText.trim());
      }
      let ty = H - spec.captionY * H - bodySize;
      for (const text of texts.filter(Boolean)) {
        const lines = wrapText(text, bodyFont, bodySize, W * 0.84);
        for (const line of lines.slice(0, 6)) {
          page.drawText(line, {
            x: originX + W * 0.08,
            y: ty,
            size: bodySize,
            font: bodyFont,
            color: rgb(ink.r, ink.g, ink.b),
          });
          ty -= bodySize * 1.5;
        }
        ty -= bodySize * 0.6;
      }
    }

    const pageLabel = `${spec.pageNumber}`;
    const labelSize = 3.2 * MM;
    const labelWidth = bodyFont.widthOfTextAtSize(pageLabel, labelSize);
    page.drawText(pageLabel, {
      x: originX + (W - labelWidth) / 2,
      y: 6 * MM,
      size: labelSize,
      font: bodyFont,
      color: rgb(ink.r, ink.g, ink.b),
      opacity: 0.55,
    });
  };

  // 封面单独一页，之后每两页书页并排成一张双页版面
  for (const sheet of sheets) {
    const page = doc.addPage([sheet.width, sheet.height]);
    for (let side = 0; side < sheet.faces.length; side += 1) {
      await drawFace(page, sheet.faces[side], side * W);
    }
  }

  return doc.save();
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const int = Number.parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  return {
    r: ((int >> 16) & 255) / 255,
    g: ((int >> 8) & 255) / 255,
    b: (int & 255) / 255,
  };
}

export async function writePdfFile(target: string, bytes: Uint8Array): Promise<void> {
  await writeFile(target, bytes);
}

export function pdfSuggestedName(title: string, preset: PagePreset): string {
  const safe = title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 40) || '影集';
  return `${safe}-${preset}.pdf`;
}
