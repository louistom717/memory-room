import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

describe('阅读器回到 v1.1 单页朴素翻页', () => {
  it('单页索引导航，左右按钮与方向键翻页', () => {
    expect(reader).toContain('const [index, setIndex] = useState(0);');
    expect(reader).toContain('const page = pages[Math.min(index, pages.length - 1)];');
    expect(reader).toContain('onClick={() => go(index - 1)}');
    expect(reader).toContain('onClick={() => go(index + 1)}');
    expect(reader).toContain('disabled={index === 0}');
    expect(reader).toContain('disabled={index === pages.length - 1}');
    expect(reader).toContain("event.key === 'ArrowRight'");
    expect(reader).toContain("event.key === 'ArrowLeft'");
    expect(reader).toContain('<span className="reader-page-number">{page.pageNumber}</span>');
  });

  it('页面按影集比例铺开，封面与内页都交给 PageSheet 渲染', () => {
    expect(reader).toContain('style={{ aspectRatio: pageRatioCss(album.pageRatio) }}');
    expect(reader).toContain('<PageSheet album={album} page={page} presetStyle={presetStyle} onOpenPhoto={openViewer} />');
    // 封面五套版式
    expect(reader).toContain('preset={normalizeCoverPreset(album.coverPreset)}');
    expect(reader).toContain('<AlbumCover');
    // 内页模板与自由排版的照片、图注、可编辑文本框照常落位
    expect(reader).toContain('{page.blocks.map((block) => (');
    expect(reader).toContain('left: `${block.x * 100}%`');
    expect(reader).toContain('width: `${block.w * 100}%`');
    expect(reader).toContain('(page.textBlocks ?? []).map((block) => (');
    expect(reader).toContain('fontSize: block.fontSize ? `${block.fontSize}cqw` : undefined');
    expect(reader).toContain('background: page.kind === \'cover\' ? presetStyle.background : \'#ffffff\'');
  });

  it('翻页是简单淡入位移，不再有 3D 翻页、拖拽手势与滚轮', () => {
    expect(reader).not.toContain('onPointerDown');
    expect(reader).not.toContain('addEventListener(\'wheel\'');
    expect(reader).not.toContain('readerGesture');
    expect(reader).not.toContain('albumSpread');
    expect(reader).not.toContain('playPaperTurn');
    expect(reader).not.toContain('reader-turn');
    expect(reader).not.toContain('reader-spread');
    expect(reader).not.toContain('reader-half');
    expect(reader).not.toContain('reader-spine');

    expect(css).toMatch(/\.reader-page\.next \{[^}]*animation: page-in-next 420ms/s);
    expect(css).toMatch(/\.reader-page\.prev \{[^}]*animation: page-in-prev 420ms/s);
    expect(css).toMatch(/@keyframes page-in-next \{[^}]*translateX\(18px\)/s);
    expect(css).toMatch(/@keyframes page-in-prev \{[^}]*translateX\(-18px\)/s);
    expect(css).not.toContain('.reader-turn');
    expect(css).not.toContain('.reader-spread');
    expect(css).not.toContain('.reader-half');
    expect(css).not.toContain('.reader-spine');
    expect(css).not.toContain('.reader-book');
    expect(css).not.toContain('--turn-lift');
  });

  it('纸面纯白、照片完整显示，不做裁切或拉伸', () => {
    const pageRule = css.match(/\.reader-page\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(pageRule).toMatch(/background:\s*#ffffff/);
    expect(pageRule).toMatch(/aspect-ratio:\s*210 \/ 297/);
    const photo = css.match(/\.reader-photo img\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(photo).toMatch(/object-fit:\s*contain/);
    expect(photo).toMatch(/object-position:\s*center/);
    expect(photo).not.toMatch(/object-fit:\s*cover/);
    expect(css).not.toMatch(/repeating-linear-gradient\([^)]*reader/);
  });
});
