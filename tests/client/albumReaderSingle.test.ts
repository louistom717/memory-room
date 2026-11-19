import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

describe('阅读器单页显示', () => {
  it('一页纸只包一层 reader-page，内容层是铺满的 reader-sheet', () => {
    expect(reader).toContain('className={`reader-page ${direction}`}');
    expect(reader).toContain('reader-sheet');
    expect(reader).not.toContain('reader-page-blank');
    // 内容层不再自带 reader-page，避免里外两层页面导致旁边空出一页
    expect(reader).not.toContain('reader-page-cover');
  });

  it('内容层绝对铺满整页，翻页仍由左右按钮与方向键控制', () => {
    expect(css).toMatch(/\.reader-sheet\s*\{[^}]*position:\s*absolute/s);
    expect(css).toMatch(/\.reader-sheet\s*\{[^}]*inset:\s*0/s);
    expect(reader).toContain('className="reader-arrow left"');
    expect(reader).toContain('className="reader-arrow right"');
    expect(reader).toContain("event.key === 'ArrowLeft'");
    expect(reader).toContain("event.key === 'ArrowRight'");
  });

  it('页码仍然保留', () => {
    expect(reader).toContain('reader-page-number');
  });
});
