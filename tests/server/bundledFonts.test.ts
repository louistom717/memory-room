import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, PDFName } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { DATE_FONTS, EN_FONTS } from '../../src/shared/fonts.ts';
import type { Album } from '../../src/shared/types.ts';
import { renderAlbumPdf } from '../../src/server/media/pdf.ts';

const root = process.cwd();
const fontDir = path.join(root, 'public', 'fonts');

const BUNDLED = [
  { id: 'inter', file: 'ofl/Inter.ttf', family: 'Inter', license: 'SIL Open Font License' },
  { id: 'jost', file: 'ofl/Jost.ttf', family: 'Jost', license: 'SIL Open Font License' },
  { id: 'eb-garamond', file: 'ofl/EBGaramond.ttf', family: 'EB Garamond', license: 'SIL Open Font License' },
  { id: 'libre-caslon', file: 'ofl/LibreCaslonText.ttf', family: 'Libre Caslon Text', license: 'SIL Open Font License' },
  { id: 'archivo', file: 'ofl/Archivo.ttf', family: 'Archivo', license: 'SIL Open Font License' },
  { id: 'source-sans', file: 'ofl/SourceSans3.ttf', family: 'Source Sans 3', license: 'SIL Open Font License' },
  { id: 'libre-bodoni', file: 'ofl/LibreBodoni.ttf', family: 'Libre Bodoni', license: 'SIL Open Font License' },
  { id: 'roboto', file: 'ofl/Roboto.ttf', family: 'Roboto', license: 'Apache License' },
  { id: 'nunito-sans', file: 'ofl/NunitoSans.ttf', family: 'Nunito Sans', license: 'SIL Open Font License' },
];

const DATE_BUNDLED = [
  { id: 'date-poster', file: 'ofl/ArchivoBlack-Regular.ttf', family: 'Archivo Black', license: 'SIL Open Font License' },
  { id: 'date-geometric', file: 'ofl/Poppins-Regular.ttf', family: 'Poppins', license: 'SIL Open Font License' },
  { id: 'date-condensed', file: 'ofl/BarlowCondensed-Regular.ttf', family: 'Barlow Condensed', license: 'SIL Open Font License' },
  { id: 'date-display', file: 'ofl/Righteous-Regular.ttf', family: 'Righteous', license: 'SIL Open Font License' },
  { id: 'date-italic', file: 'ofl/LibreBaskerville-Italic.ttf', family: 'Libre Baskerville', license: 'SIL Open Font License' },
  { id: 'date-marker', file: 'ofl/PermanentMarker-Regular.ttf', family: 'Permanent Marker', license: 'Apache License' },
  // 上一版日期字体保留文件，旧拍立得仍可回显
  { id: 'date-typewriter', file: 'ofl/SpecialElite-Regular.ttf', family: 'Special Elite', license: 'Apache License' },
  { id: 'date-editorial', file: 'ofl/PlayfairDisplay.ttf', family: 'Playfair Display', license: 'SIL Open Font License' },
  { id: 'date-deco', file: 'ofl/PoiretOne-Regular.ttf', family: 'Poiret One', license: 'SIL Open Font License' },
  { id: 'date-hand', file: 'ofl/RockSalt-Regular.ttf', family: 'Rock Salt', license: 'Apache License' },
];

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|css)$/.test(entry.name)) out.push(full);
  }
  return out;
}

describe('内置开源字体：打包、可用性、离线与 PDF 嵌入', () => {
  it('九款字体文件与许可都已随仓库提交，且是可解析的 Regular', () => {
    for (const item of BUNDLED) {
      const file = path.join(fontDir, ...item.file.split('/'));
      expect(existsSync(file)).toBe(true);
      expect(statSync(file).size).toBeGreaterThan(40_000);

      const font = fontkit.create(readFileSync(file)) as unknown as {
        familyName: string;
        'OS/2'?: { usWeightClass: number };
      };
      expect(font.familyName).toBe(item.family);
      expect(font['OS/2']?.usWeightClass).toBe(400);

      const option = EN_FONTS.find((entry) => entry.id === item.id);
      expect(option?.bundledFile).toBe(item.file);
      const license = path.join(fontDir, ...(option?.bundledLicense ?? '').split('/'));
      expect(existsSync(license)).toBe(true);
      expect(readFileSync(license, 'utf8')).toContain(item.license);
    }
  });

  it('字体来源清单记录来源、版本、许可与本地许可文件', () => {
    const sources = JSON.parse(readFileSync(path.join(fontDir, 'SOURCES.json'), 'utf8')) as {
      fonts: {
        file: string;
        source: string;
        url: string;
        version: string;
        license: string;
        licenseFile: string;
      }[];
    };
    expect(sources.fonts).toHaveLength(BUNDLED.length);
    for (const item of BUNDLED) {
      const entry = sources.fonts.find((font) => font.file === `public/fonts/${item.file}`);
      expect(entry).toBeDefined();
      expect(entry?.source.length).toBeGreaterThan(0);
      expect(entry?.url).toMatch(/^https:\/\/github\.com\//);
      expect(entry?.version).toMatch(/\d+\.\d+/);
      expect(entry?.license).toContain(item.license);
      expect(existsSync(path.join(root, ...(entry?.licenseFile ?? '').split('/')))).toBe(true);
    }
  });

  it('日期字体随仓库提交，数字字形可用且来源许可齐全', () => {
    const sources = JSON.parse(readFileSync(path.join(fontDir, 'SOURCES.json'), 'utf8')) as {
      dateFonts: {
        file: string;
        source: string;
        url: string;
        version: string;
        license: string;
        licenseFile: string;
      }[];
    };
    expect(sources.dateFonts).toHaveLength(DATE_BUNDLED.length);
    for (const item of DATE_BUNDLED) {
      const file = path.join(fontDir, ...item.file.split('/'));
      expect(existsSync(file)).toBe(true);
      const font = fontkit.create(readFileSync(file)) as unknown as {
        familyName: string;
        characterSet: number[];
      };
      expect(font.familyName).toBe(item.family);
      for (let digit = 0; digit <= 9; digit += 1) {
        expect(font.characterSet).toContain(48 + digit);
      }

      const option = DATE_FONTS.find((entry) => entry.id === item.id);
      expect(option?.bundledFile).toBe(item.file);
      const license = path.join(fontDir, ...(option?.bundledLicense ?? '').split('/'));
      expect(existsSync(license)).toBe(true);
      expect(readFileSync(license, 'utf8')).toContain(item.license);

      const entry = sources.dateFonts.find((font) => font.file === `public/fonts/${item.file}`);
      expect(entry).toBeDefined();
      expect(entry?.source.length).toBeGreaterThan(0);
      expect(entry?.url).toMatch(/^https:\/\/github\.com\//);
      expect(entry?.version).toMatch(/\d+\.\d+/);
      expect(entry?.license).toContain(item.license);
      expect(existsSync(path.join(root, ...(entry?.licenseFile ?? '').split('/')))).toBe(true);
    }
  });

  it('源码与字体清单里没有任何在线字体服务地址', () => {
    const files = [
      ...walk(path.join(root, 'src')),
      path.join(fontDir, 'SOURCES.json'),
      path.join(root, 'index.html'),
    ].filter((file) => existsSync(file));
    const online = /fonts\.googleapis\.com|fonts\.gstatic\.com|use\.typekit\.net|fonts\.bunny\.net|fast\.fonts\.net/;
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      expect(online.test(text), `${path.relative(root, file)} 引用了在线字体服务`).toBe(false);
    }
  });

  it('PDF 导出直接嵌入本地打包字体文件，取到的是 Inter 而不是回退字体', async () => {
    const album: Album = {
      id: 'album-font-test',
      title: '字体',
      coverPhotoId: null,
      photoIds: [],
      stylePreset: 'editorial',
      typography: { titleFont: 'serif', bodyPosition: 'bottom', bodySize: 'md' },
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
              h: 0.3,
              text: 'Inter typesetting 2026',
              role: 'title',
              fontFamily: 'inter',
              fontSize: 8,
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

    const bytes = await renderAlbumPdf({
      album,
      photos: [],
      notes: [],
      includeNotes: false,
      pagePreset: 'a4',
      photosDir: root,
    });
    expect(Buffer.from(bytes).toString('latin1').startsWith('%PDF-')).toBe(true);

    // 解析导出的 PDF，确认嵌入的是打包的 Inter 字体文件本身，而不是衬线/无衬线回退。
    const parsed = await PDFDocument.load(bytes);
    const embedded: string[] = [];
    for (const [, obj] of parsed.context.enumerateIndirectObjects()) {
      const dict = obj as unknown as { get?: (name: unknown) => { toString(): string } | undefined };
      if (typeof dict.get !== 'function') continue;
      if (dict.get(PDFName.of('Type'))?.toString() !== '/Font') continue;
      const base = dict.get(PDFName.of('BaseFont'));
      if (base) embedded.push(base.toString());
    }
    expect(embedded.some((name) => /^\/Inter-Regular/.test(name))).toBe(true);
  });

  it('映射的商业字体（Univers）导出时嵌入打包的 Roboto', async () => {
    const fontOf = (family: string): Album => ({
      id: `album-${family}`,
      title: '字体',
      coverPhotoId: null,
      photoIds: [],
      stylePreset: 'editorial',
      typography: { titleFont: 'serif', bodyPosition: 'bottom', bodySize: 'md' },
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
              h: 0.3,
              text: 'Univers typesetting 2026',
              role: 'title',
              fontFamily: family,
              fontSize: 8,
            },
          ],
        },
      ],
      pageRatio: 'portrait',
      coverPreset: 'minimal',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      lastExportAt: null,
    });

    const bytes = await renderAlbumPdf({
      album: fontOf('univers'),
      photos: [],
      notes: [],
      includeNotes: false,
      pagePreset: 'a4',
      photosDir: root,
    });
    const parsed = await PDFDocument.load(bytes);
    const embedded: string[] = [];
    for (const [, obj] of parsed.context.enumerateIndirectObjects()) {
      const dict = obj as unknown as { get?: (name: unknown) => { toString(): string } | undefined };
      if (typeof dict.get !== 'function') continue;
      if (dict.get(PDFName.of('Type'))?.toString() !== '/Font') continue;
      const base = dict.get(PDFName.of('BaseFont'));
      if (base) embedded.push(base.toString());
    }
    expect(embedded.some((name) => /^\/Roboto/.test(name))).toBe(true);
  });
});
