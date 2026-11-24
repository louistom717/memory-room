import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import sharp from 'sharp';
import {
  buildAlbumPages,
  captionFontCqw,
  PAGE_PRESETS,
  PAGE_RATIO_VALUES,
  SPINE_GAP_MM,
  normalizePageRatio,
  textFlow,
  textFontSize,
  textSegments,
  type AlbumPage,
  type PagePreset,
} from '../../shared/albumLayout.ts';
import { resolveAlbumPaper, resolveCoverTone } from '../../shared/albumModel.ts';
import type { Album, AlbumFontRun, Note, Photo } from '../../shared/types.ts';
import { containRect } from '../../shared/fit.ts';
import { fontFallback, bundledFontFile } from '../../shared/fonts.ts';
import { normalizeWallGradient, wallGradientColorAt } from '../../shared/wall.ts';
import { createFontResolver } from './systemFonts.ts';
import { StoreError } from '../store/store.ts';

const MM = 2.834645669;

/** 源码运行（src/server/media）与交付产物（dist-server/server/media）向上三级都是应用根目录。 */
const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

export interface FontDirOptions {
  env?: NodeJS.ProcessEnv;
  cwd?: string;
  appRoot?: string;
}

/**
 * PDF 字体目录的探测顺序：显式 MEMORY_FONT_DIR → 工作目录 public/fonts → 工作目录 dist/fonts
 * → 应用根目录 public/fonts → 应用根目录 dist/fonts。
 * 交付包里没有 public，构建时 public/fonts 会被复制到 dist/fonts，由后两级命中。
 */
export function resolveFontDirs(options: FontDirOptions = {}): string[] {
  const env = options.env ?? process.env;
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const appRoot = path.resolve(options.appRoot ?? APP_ROOT);
  const candidates: string[] = [];
  if (env.MEMORY_FONT_DIR) candidates.push(path.resolve(env.MEMORY_FONT_DIR));
  candidates.push(
    path.join(cwd, 'public', 'fonts'),
    path.join(cwd, 'dist', 'fonts'),
    path.join(appRoot, 'public', 'fonts'),
    path.join(appRoot, 'dist', 'fonts'),
  );
  // 工作目录就是应用根目录时两级会重复，按平台大小写规则去重，避免重复探测。
  const seen = new Set<string>();
  const dirs: string[] = [];
  for (const dir of candidates) {
    const key = process.platform === 'win32' ? dir.toLowerCase() : dir;
    if (seen.has(key)) continue;
    seen.add(key);
    dirs.push(dir);
  }
  return dirs;
}

/** 在候选目录里按顺序查找字体文件（支持 ofl/xxx.ttf 这类子路径），返回第一个命中的完整路径。 */
export function findFontFile(dirs: readonly string[], name: string): string | null {
  const parts = name.split('/').filter(Boolean);
  for (const dir of dirs) {
    const file = path.join(dir, ...parts);
    if (existsSync(file)) return file;
  }
  return null;
}

interface FontCache {
  serif: Buffer | null;
  sans: Buffer | null;
}

let fontCache: FontCache | null = null;

async function loadFonts(): Promise<FontCache> {
  if (fontCache) return fontCache;
  const dirs = resolveFontDirs();
  const read = async (name: string): Promise<Buffer | null> => {
    const file = findFontFile(dirs, name);
    if (!file) return null;
    try {
      return await readFile(file);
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

export interface TextRunPlacement {
  text: string;
  x: number;
  y: number;
}

interface StyledChar {
  ch: string;
  font: PDFFont;
  bold: boolean;
}

interface StyledPiece {
  text: string;
  font: PDFFont;
  bold: boolean;
}

/** 按分段字体逐字展开，换行时每一项都带着自己的字体与字重。 */
function styledChars(
  text: string,
  runs: AlbumFontRun[] | undefined,
  baseFont: PDFFont,
  fontFor: (family: string) => PDFFont,
  baseBold = false,
): StyledChar[] {
  const chars: StyledChar[] = [];
  for (const segment of textSegments(text, runs)) {
    const font = segment.fontFamily ? fontFor(segment.fontFamily) : baseFont;
    const bold = segment.bold ?? baseBold;
    for (const ch of Array.from(segment.text)) chars.push({ ch, font, bold });
  }
  return chars;
}

/** 按分段字体做逐字换行，相邻同字体同字重的字符合并成一段，便于一次绘制。 */
function wrapStyledChars(chars: StyledChar[], size: number, maxWidth: number): StyledPiece[][] {
  const lines: StyledPiece[][] = [];
  const headForbidden = /^[，。、；：？！）》」』】…—,.;:?!)\]}]$/;
  let line: StyledPiece[] = [];
  let width = 0;
  const push = (ch: string, font: PDFFont, bold: boolean) => {
    const last = line[line.length - 1];
    if (last && last.font === font && last.bold === bold) last.text += ch;
    else line.push({ text: ch, font, bold });
  };
  const flush = () => {
    if (line.length > 0) lines.push(line);
    line = [];
    width = 0;
  };
  for (const { ch, font, bold } of chars) {
    if (ch === '\n') {
      flush();
      continue;
    }
    if (ch === '\r') continue;
    const charWidth = font.widthOfTextAtSize(ch, size);
    if (width + charWidth > maxWidth && line.length > 0) {
      if (headForbidden.test(ch)) {
        push(ch, font, bold);
        width += charWidth;
        continue;
      }
      lines.push(line);
      line = [];
      width = 0;
    }
    push(ch, font, bold);
    width += charWidth;
  }
  flush();
  return lines;
}

/**
 * 按文字排列计算文字在文本框里的落位（PDF 坐标，y 向上）。
 * 横排逐行向下、右对齐时贴右边缘；竖排逐字向下、列按写作方向生长。
 */
export function placeTextRuns(input: {
  lines: string[];
  chars: string[];
  vertical: boolean;
  rtl: boolean;
  valign: 'top' | 'bottom';
  size: number;
  boxLeft: number;
  boxRight: number;
  boxTop: number;
  boxBottom: number;
  lineWidth: (line: string) => number;
}): TextRunPlacement[] {
  const { lines, chars, vertical, rtl, valign, size, boxLeft, boxRight, boxTop, boxBottom, lineWidth } = input;
  const runs: TextRunPlacement[] = [];
  const bottom = valign === 'bottom';
  if (vertical) {
    const step = size * 1.15;
    const columnStep = size * 1.35;
    const columnCount = Math.max(1, Math.floor((boxRight - boxLeft) / columnStep));
    const rowsPerColumn = Math.max(1, Math.floor((boxTop - boxBottom) / step));
    for (let i = 0; i < chars.length; i += 1) {
      const column = Math.floor(i / rowsPerColumn);
      if (column >= columnCount) break;
      const ch = chars[i];
      if (!ch.trim()) continue;
      const row = i % rowsPerColumn;
      // 下对齐时每列按实际字数贴到文本框底部
      const rows = Math.min(rowsPerColumn, chars.length - column * rowsPerColumn);
      const columnTop = bottom ? boxBottom + rows * step : boxTop;
      runs.push({
        text: ch,
        x: rtl
          ? boxRight - column * columnStep - size * 0.9
          : boxLeft + column * columnStep + size * 0.08,
        y: columnTop - (row + 1) * step + size * 0.15,
      });
    }
    return runs;
  }
  const lineGap = size * 1.6;
  const visible = Math.min(lines.length, Math.max(0, Math.floor((boxTop - boxBottom) / lineGap)));
  let y = bottom ? boxBottom + visible * lineGap - size * 1.1 : boxTop - size * 1.1;
  for (const line of lines) {
    if (y < boxBottom) break;
    runs.push({ text: line, x: rtl ? boxRight - lineWidth(line) : boxLeft, y });
    y -= lineGap;
  }
  return runs;
}

interface PdfSheet {
  width: number;
  height: number;
  /** 一张纸上的书页：封面只有一页，内页为左右两页（右侧可为空） */
  faces: (AlbumPage | null)[];
  /** 每一面在纸张上的横向起点；右页在书脊间隙之后，不贴住左页 */
  offsets: number[];
}

/**
 * 按阅读时的双页版面重排：封面单独一张竖版纸，
 * 之后的书页两两并排，纸张宽度是两页加书脊间隙；
 * 间隙只加在两张单页之间，单页画幅与内容比例不变。
 */
export function buildPdfSheets(
  pages: AlbumPage[],
  pageW: number,
  pageH: number,
  spineGap = 0,
): PdfSheet[] {
  if (pages.length === 0) return [];
  const gap = Number.isFinite(spineGap) && spineGap > 0 ? spineGap : 0;
  const sheets: PdfSheet[] = [{ width: pageW, height: pageH, faces: [pages[0]], offsets: [0] }];
  for (let index = 1; index < pages.length; index += 2) {
    sheets.push({
      width: pageW * 2 + gap,
      height: pageH,
      faces: [pages[index], pages[index + 1] ?? null],
      offsets: [0, pageW + gap],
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
  // 与 loadFonts 同一套探测顺序：源码目录用 public/fonts，交付目录用 dist/fonts。
  const fontDirs = resolveFontDirs();

  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);

  // fontkit 对 Noto CJK 的 CFF 子集化会抛 RangeError，这里整字体嵌入。
  // 衬线 / 无衬线各嵌一款，才能让每个文本框的字体与排版界面一致。
  const serifBuffer = fonts.serif ?? fonts.sans;
  const sansBuffer = fonts.sans ?? fonts.serif;
  if (!serifBuffer || !sansBuffer) {
    throw new StoreError('FONT_MISSING', '缺少中文字体文件（public/fonts 或 dist/fonts），无法生成 PDF', 500);
  }
  const serifFont = await doc.embedFont(serifBuffer, { subset: false });
  const sansFont = serifBuffer === sansBuffer ? serifFont : await doc.embedFont(sansBuffer, { subset: false });

  // 纸张尺寸：方形版式固定 210×210；A4 按影集页面比例决定横竖，
  // 让 PDF 画幅与阅读器一致（横版 297×210，方形 210×210）。
  const base = PAGE_PRESETS[pagePreset];
  const ratio = PAGE_RATIO_VALUES[normalizePageRatio(album.pageRatio)];
  const shortMm = Math.min(base.widthMm, base.heightMm);
  const longMm = Math.max(base.widthMm, base.heightMm);
  let widthMm = shortMm;
  let heightMm = shortMm;
  if (pagePreset !== 'square' && ratio > 1) {
    widthMm = longMm;
    heightMm = shortMm;
  } else if (pagePreset !== 'square' && ratio < 1) {
    widthMm = shortMm;
    heightMm = longMm;
  }
  const W = widthMm * MM;
  const H = heightMm * MM;
  const pages = buildAlbumPages({ album, photos, notes, includeNotes });
  const photoById = new Map(photos.map((p) => [p.id, p]));
  const imageCache = new Map<string, PDFImage>();

  // 打包字体直接嵌入字体目录下的本地文件（源码是 public/fonts，交付包是 dist/fonts），
  // 与界面用同一份字形；其余商业字体只有本机装了才嵌入，缺失时按衬线/无衬线回退，
  // 保证 PDF 里不会出现空白字或方框。
  const resolveSystemFont = createFontResolver();
  const familyFonts = new Map<string, PDFFont>();
  const usedFamilies = new Set<string>();
  for (const page of pages) {
    for (const block of page.textBlocks ?? []) {
      if (block.fontFamily) usedFamilies.add(block.fontFamily);
      for (const run of block.fontRuns ?? []) if (run.fontFamily) usedFamilies.add(run.fontFamily);
    }
  }
  for (const family of usedFamilies) {
    if (family === 'serif' || family === 'sans') continue;
    const bundled = bundledFontFile(family);
    const file = bundled ? findFontFile(fontDirs, bundled) : resolveSystemFont(family);
    if (!file) continue;
    try {
      familyFonts.set(family, await doc.embedFont(await readFile(file), { subset: false }));
    } catch {
      // 字体文件损坏或格式不受支持时保持回退。
    }
  }
  const fontFor = (family: unknown): PDFFont => {
    if (typeof family === 'string') {
      const embedded = familyFonts.get(family);
      if (embedded) return embedded;
    }
    return fontFallback(family) === 'sans' ? sansFont : serifFont;
  };

  const loadImage = async (photoId: string): Promise<PDFImage | null> => {
    const cached = imageCache.get(photoId);
    if (cached) return cached;
    const photo = photoById.get(photoId);
    if (!photo) return null;
    // 用导入时原样保存的原图，不用缩略图；只按 EXIF 摆正方向，不缩放、不裁切。
    const source = path.join(photosDir, ...photo.originalPath.split('/'));
    try {
      // 先读成 Buffer 再交给 sharp：直接传文件路径会让 libvips 一直占用文件句柄，
      // 在 Windows 上会导致删照片/删数据目录时报 EBUSY。
      const input = await readFile(source);
      // PNG 是无损编码，照片比例与像素尺寸都保持导入时的样子。
      const png = await sharp(input).rotate().png().toBuffer();
      const image = await doc.embedPng(png);
      imageCache.set(photoId, image);
      return image;
    } catch {
      return null;
    }
  };

  const paper = resolveAlbumPaper(album);
  const paperInk = hexToRgb(paper.ink);
  const paperBg = hexToRgb(paper.background);
  const coverBg = hexToRgb(resolveCoverTone(album));
  const captionSize = (captionFontCqw(album.typography.bodySize) / 100) * W;
  const sheets = buildPdfSheets(pages, W, H, SPINE_GAP_MM * MM);
  // 与阅读页同一套文字排列：写作方向决定横排对齐，横/竖排决定行或列的生长方向。
  const flow = textFlow(album.typography);
  const verticalText = flow.orientation === 'vertical';
  const rightToLeft = flow.direction === 'rtl';

  /** 把一页书页画进版面的某半边；左页从 0 起，右页从书脊间隙之后起。 */
  const drawFace = async (page: PDFPage, spec: AlbumPage | null, originX: number): Promise<void> => {
    const isCover = spec?.kind === 'cover';
    const faceBg = isCover ? coverBg : paperBg;
    const faceInk = paperInk;
    page.drawRectangle({ x: originX, y: 0, width: W, height: H, color: rgb(faceBg.r, faceBg.g, faceBg.b) });
    if (!spec) return;

    // 自由排版时标题是可选中的文字元素，避免再画一遍默认封面标题。
    if (spec.kind === 'cover' && spec.title && !spec.textBlocks?.length) {
      const titleFont = fontFor(album.typography.titleFont);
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
          color: rgb(faceInk.r, faceInk.g, faceInk.b),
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

    // 自由排版里的文字元素：位置、字号、字体、颜色与编辑器完全一致。
    for (const tb of spec.textBlocks ?? []) {
      const font = fontFor(tb.fontFamily ?? album.typography.titleFont);
      const size = (textFontSize(tb) / 100) * W;
      const textInk = tb.color ? hexToRgb(tb.color) : faceInk;
      const ink = rgb(textInk.r, textInk.g, textInk.b);
      const boxLeft = originX + tb.x * W;
      const boxRight = originX + (tb.x + tb.w) * W;
      const boxTop = H - tb.y * H;
      // 与阅读页一样以文本框下边缘为界，框外的文字不画出来。
      const boxBottom = H - (tb.y + tb.h) * H;

      // PDF 没有渐变文字填充 API：按字取样近似（见下方 drawInk）。
      // 限制：是逐字阶梯而非连续渐变，字号越大阶梯感越明显；四角方向用起终点投影近似 CSS 的
      // magic-corner，非方形文本框的等色线角度可能与浏览器略有差异；径向按中心到角点归一化，
      // 四边中点会比浏览器略早到达终点色。空格不绘制，但仍会推进字距。
      const gradient = normalizeWallGradient(tb.colorGradient);
      const gradientColors = new Map<string, ReturnType<typeof rgb>>();
      const gradientInkAt = (x: number, y: number) => {
        const relX = boxRight > boxLeft ? (x - boxLeft) / (boxRight - boxLeft) : 0.5;
        // drawText 的 y 是基线，用字高 0.35 处近似字中心，再换算成框内自上而下的比例。
        const relY = boxTop > boxBottom ? (boxTop - (y + size * 0.35)) / (boxTop - boxBottom) : 0.5;
        const hex = wallGradientColorAt(gradient, relX, relY, boxRight > boxLeft && boxTop > boxBottom
          ? (boxRight - boxLeft) / (boxTop - boxBottom)
          : 1) ?? tb.color ?? '#000000';
        const cached = gradientColors.get(hex);
        if (cached) return cached;
        const parsed = hexToRgb(hex);
        const color = rgb(parsed.r, parsed.g, parsed.b);
        gradientColors.set(hex, color);
        return color;
      };

      const drawInk = (content: string, x: number, y: number, drawFont: PDFFont, bold: boolean) => {
        if (!gradient) {
          page.drawText(content, { x, y, size, font: drawFont, color: ink });
          // 加粗：PDF 只有常规字重时用轻微重描模拟，保证导出后能看出加粗。
          if (bold) {
            page.drawText(content, { x: x + size * 0.035, y, size, font: drawFont, color: ink });
          }
          return;
        }
        // 渐变文字逐字取色：每个字用字中心在文本框内的相对位置采样，加粗重描使用同一颜色。
        let cursor = x;
        for (const ch of Array.from(content)) {
          const charWidth = drawFont.widthOfTextAtSize(ch, size);
          const color = gradientInkAt(cursor + charWidth / 2, y);
          page.drawText(ch, { x: cursor, y, size, font: drawFont, color });
          if (bold) {
            page.drawText(ch, { x: cursor + size * 0.035, y, size, font: drawFont, color });
          }
          cursor += charWidth;
        }
      };

      if (tb.fontRuns && tb.fontRuns.length > 0) {
        // 块内多段字体/字重：逐字带着自己的字体换行/成列，位置算法与单字体路径一致。
        const chars = styledChars(tb.text, tb.fontRuns, font, fontFor, tb.bold === true);
        if (verticalText) {
          const step = size * 1.15;
          const columnStep = size * 1.35;
          const columnCount = Math.max(1, Math.floor((boxRight - boxLeft) / columnStep));
          const rowsPerColumn = Math.max(1, Math.floor((boxTop - boxBottom) / step));
          const flat = chars.filter((item) => item.ch !== '\n' && item.ch !== '\r');
          for (let i = 0; i < flat.length; i += 1) {
            const column = Math.floor(i / rowsPerColumn);
            if (column >= columnCount) break;
            const { ch, font: charFont, bold: charBold } = flat[i];
            if (!ch.trim()) continue;
            const row = i % rowsPerColumn;
            const rows = Math.min(rowsPerColumn, flat.length - column * rowsPerColumn);
            const columnTop = flow.verticalAlign === 'bottom' ? boxBottom + rows * step : boxTop;
            drawInk(
              ch,
              rightToLeft
                ? boxRight - column * columnStep - size * 0.9
                : boxLeft + column * columnStep + size * 0.08,
              columnTop - (row + 1) * step + size * 0.15,
              charFont,
              charBold,
            );
          }
        } else {
          const lines = wrapStyledChars(chars, size, tb.w * W);
          const lineGap = size * 1.6;
          const visible = Math.min(lines.length, Math.max(0, Math.floor((boxTop - boxBottom) / lineGap)));
          let y = flow.verticalAlign === 'bottom'
            ? boxBottom + visible * lineGap - size * 1.1
            : boxTop - size * 1.1;
          for (const line of lines) {
            if (y < boxBottom) break;
            const lineWidth = line.reduce((sum, piece) => sum + piece.font.widthOfTextAtSize(piece.text, size), 0);
            let x = rightToLeft ? boxRight - lineWidth : boxLeft;
            for (const piece of line) {
              drawInk(piece.text, x, y, piece.font, piece.bold);
              x += piece.font.widthOfTextAtSize(piece.text, size);
            }
            y -= lineGap;
          }
        }
      } else {
        // 竖排逐字成列，横排整行换行；对齐方向与编辑器、阅读页一致。
        const runs = placeTextRuns({
          lines: verticalText ? [] : wrapText(tb.text, font, size, tb.w * W),
          chars: verticalText ? Array.from(tb.text.replace(/\r?\n/g, '')) : [],
          vertical: verticalText,
          rtl: rightToLeft,
          valign: flow.verticalAlign,
          size,
          boxLeft,
          boxRight,
          boxTop,
          boxBottom,
          lineWidth: (line) => font.widthOfTextAtSize(line, size),
        });
        for (const run of runs) drawInk(run.text, run.x, run.y, font, tb.bold === true);
      }
    }

    if (includeNotes) {
      const texts: string[] = [];
      if (spec.kind === 'cover' && spec.title) texts.push('');
      for (const block of spec.blocks) {
        if (block.noteText?.trim()) texts.push(block.noteText.trim());
      }
      let ty = H - spec.captionY * H - captionSize;
      for (const text of texts.filter(Boolean)) {
        const lines = wrapText(text, serifFont, captionSize, W * 0.84);
        for (const line of lines.slice(0, 6)) {
          page.drawText(line, {
            x: originX + W * 0.08,
            y: ty,
            size: captionSize,
            font: serifFont,
            color: rgb(faceInk.r, faceInk.g, faceInk.b),
          });
          ty -= captionSize * 1.8;
        }
        ty -= captionSize * 0.6;
      }
    }

    const pageLabel = `${spec.pageNumber}`;
    const labelSize = (2.2 / 100) * W;
    const labelWidth = serifFont.widthOfTextAtSize(pageLabel, labelSize);
    page.drawText(pageLabel, {
      x: originX + W * 0.88 - labelWidth,
      y: H * 0.034,
      size: labelSize,
      font: serifFont,
      color: rgb(faceInk.r, faceInk.g, faceInk.b),
      opacity: 0.55,
    });
  };

  // 封面单独一页，之后每两页书页并排成一张双页版面
  for (const sheet of sheets) {
    const page = doc.addPage([sheet.width, sheet.height]);
    for (let side = 0; side < sheet.faces.length; side += 1) {
      await drawFace(page, sheet.faces[side], sheet.offsets[side] ?? 0);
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
