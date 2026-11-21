import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const editor = readFileSync(new URL('../../src/client/pages/AlbumEditor.tsx', import.meta.url), 'utf8');
const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');
const pdf = readFileSync(new URL('../../src/server/media/pdf.ts', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

describe('排版即成品：编辑器、阅读器与 PDF 使用同一套几何与字号', () => {
  it('照片收框统一用贴边锚定的 fitPhotoBoxAnchored，并带上同一份页面比例', () => {
    expect(editor).toContain('fitPhotoBoxAnchored(element, photo.width / photo.height, pageRatioValue)');
    // 构建阅读页的共享函数也必须是 anchored 版本，且同样带页面比例
    const layout = readFileSync(new URL('../../src/shared/albumLayout.ts', import.meta.url), 'utf8');
    expect(layout).toContain('export function fitPhotoBoxAnchored');
    expect(layout).toContain('fitPhotoBoxAnchored(block, photo.width / photo.height, pageRatio)');
    expect(layout).toContain('blocks.push(fitBlock({ photoId: el.photoId');
  });

  it('文字字号统一走 textFontSize，PDF 按页面宽度比例换算', () => {
    expect(editor).toContain('textFontSize({');
    expect(reader).toContain('fontSize: `${textFontSize(block)}cqw`');
    expect(reader).not.toContain('block.fontSize ? `${block.fontSize}cqw` : undefined');
    expect(pdf).toContain('textFontSize(tb)');
    expect(pdf).toContain('/ 100) * W');
  });

  it('PDF 按每个文本框自己的字体选择嵌入字体，不再统一一种', () => {
    expect(pdf).toContain('fontFor(tb.fontFamily ?? album.typography.titleFont)');
    expect(pdf).toContain('const serifFont = await doc.embedFont');
    expect(pdf).toContain('const sansFont =');
  });

  it('阅读器与 PDF 的正文行高一致', () => {
    expect(css).toMatch(/\.reader-text\s*\{[^}]*line-height:\s*1\.6/s);
    expect(pdf).toContain('const lineGap = size * 1.6');
    expect(pdf).toContain('y -= lineGap');
    // 图注字号也按页宽百分比，阅读器与 PDF 一致
    expect(css).toMatch(
      /\.reader-caption\.md\s*\{\s*font-size:\s*calc\(3\.1cqw \* var\(--app-text-scale, 1\)\)/,
    );
    expect(pdf).toContain('captionFontCqw(album.typography.bodySize)');
  });

  it('PDF 画幅跟随影集页面比例，而不是固定 A4 竖版', () => {
    expect(pdf).toContain('PAGE_RATIO_VALUES[normalizePageRatio(album.pageRatio)]');
    expect(pdf).toContain("if (pagePreset !== 'square' && ratio > 1)");
    expect(pdf).toContain('widthMm = longMm;');
    expect(pdf).toContain('heightMm = longMm;');
  });

  it('内页纸色在编辑器、阅读器与 PDF 三处都由同一解析函数给出', () => {
    expect(editor).toContain('resolveAlbumPaper({ paper, coverPreset })');
    expect(reader).toContain('resolveAlbumPaper(album)');
    expect(pdf).toContain('resolveAlbumPaper(album)');
    expect(pdf).toContain('const faceBg = isCover ? coverBg : paperBg');
  });
});
