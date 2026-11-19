import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const editor = readFileSync(new URL('../../src/client/pages/AlbumEditor.tsx', import.meta.url), 'utf8');
const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');
const cover = readFileSync(new URL('../../src/client/components/AlbumCover.tsx', import.meta.url), 'utf8');
const pdf = readFileSync(new URL('../../src/server/media/pdf.ts', import.meta.url), 'utf8');
const shelf = readFileSync(new URL('../../src/client/pages/AlbumsPage.tsx', import.meta.url), 'utf8');

describe('影集照片：原图不裁切、不改比例、不压缩', () => {
  it('排版页、阅读页与封面都直接使用原图', () => {
    expect(editor).toContain('/media/original/${element.photoId}');
    expect(editor).toContain('photoSize="original"');
    expect(reader).toContain('/media/original/${block.photoId}');
    expect(reader).toContain('photoSize="original"');
    expect(cover).toContain("src={photoSize === 'original' ? `/media/original/${photoId}`");
  });

  it('书架缩略图仍用小图，但只是界面显示，不参与排版与导出', () => {
    expect(shelf).toContain('photoSize="640"');
    expect(cover).toContain('/media/thumb/${photoId}/${photoSize}');
  });

  it('导出 PDF 读取图片原文件，按 EXIF 摆正后用无损 PNG 嵌入，不做缩放与裁切', () => {
    expect(pdf).toContain('photo.originalPath');
    expect(pdf).toContain('.rotate().png()');
    expect(pdf).not.toContain('thumbs[\'1600\']');
    expect(pdf).not.toContain('quality: 82');
    expect(pdf).not.toContain('.resize(');
  });

  it('照片比例沿用导入时记录的原始宽高，不按缩略图重新推导', () => {
    expect(editor).toContain('photo.width / photo.height');
  });
});
