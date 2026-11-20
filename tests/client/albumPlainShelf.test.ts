import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const page = readFileSync(new URL('../../src/client/pages/AlbumsPage.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

describe('书架回到 v1.1 朴素卡片列表', () => {
  it('每本影集展示封面版式渲染、书名、张数、风格与更新时间', () => {
    expect(page).toContain(
      'className={`album-cover style-${album.stylePreset} ratio-${normalizePageRatio(album.pageRatio)}`}',
    );
    expect(page).toContain('<AlbumCover');
    expect(page).toContain('preset={normalizeCoverPreset(album.coverPreset)}');
    expect(page).toContain('textBlocks={coverTextBlocks(album)}');
    expect(page).toContain('photoSize="640"');
    expect(page).toContain('<h3>{album.title}</h3>');
    expect(page).toContain('{album.photoIds.length} 张 · {STYLE_PRESETS[album.stylePreset].label}');
    expect(page).toContain('{formatShortDate(album.updatedAt)}');
    // 书架不再直接铺原始照片缩略图
    expect(page).not.toContain('src={`/media/thumb/${album.coverPhotoId}/640`}');
  });

  it('能新建、进入阅读、编辑与删除', () => {
    expect(page).toContain('<Link to="/albums/new" className="btn">');
    expect(page).toContain('onClick={() => navigate(`/albums/${album.id}`)}');
    expect(page).toContain('navigate(`/albums/${album.id}/edit`)');
    expect(page).toContain('await api.deleteAlbum(id);');
  });

  it('不再出现书脊陈列、书架外观与开书转场', () => {
    expect(page).not.toContain('book-spine');
    expect(page).not.toContain('shelfCssVars');
    expect(page).not.toContain('BookOpening');
    expect(page).not.toContain('shelf-look');
    expect(page).not.toContain('is-pulled');
    expect(page).not.toContain('albumSpineLook');
  });

  it('样式表是朴素卡片与隔板，没有任何拟物书架规则', () => {
    const cover = css.match(/\.album-cover\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(cover).toMatch(/width:\s*100%/);
    expect(cover).toMatch(/height:\s*var\(--shelf-cover-height\)/);
    expect(css).toMatch(/\.album-slot\s*\{[^}]*calc\(var\(--shelf-cover-height\) \* 210 \/ 297\)/s);
    expect(css).toMatch(/\.shelf-row\s*\{[^}]*flex-wrap:\s*wrap/s);
    expect(css).toMatch(/\.shelf-board\s*\{[^}]*linear-gradient/s);
    expect(css).not.toContain('.book-spine');
    expect(css).not.toContain('.shelf.style-');
    expect(css).not.toContain('.book-actions');
    expect(css).not.toContain('.book-opening');
    expect(css).not.toContain('@keyframes book-open');
    expect(css).not.toContain('.shelf-look');
  });
});
