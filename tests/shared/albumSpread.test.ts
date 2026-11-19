import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { maxSpreadOf, spreadAt, spreadDuringTurn } from '../../src/shared/albumSpread.ts';
import { spreadRatioCss } from '../../src/shared/albumLayout.ts';
import type { AlbumPage } from '../../src/shared/albumLayout.ts';

const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`));
  expect(match, `缺少样式 ${selector}`).not.toBeNull();
  return match?.[1] ?? '';
}

function page(pageNumber: number, kind: AlbumPage['kind'] = 'photos'): AlbumPage {
  return { kind, pageNumber, blocks: [], captionY: 0.88 };
}

const pages = [page(1, 'cover'), page(2), page(3), page(4), page(5)];

describe('双页阅读：左页与右页的配对', () => {
  it('第 0 摊只摊开封面，左页留空', () => {
    expect(spreadAt(pages, 0)).toEqual({ left: null, right: pages[0] });
  });

  it('之后每摊左右各一页，页码连续', () => {
    expect(spreadAt(pages, 1)).toEqual({ left: pages[1], right: pages[2] });
    expect(spreadAt(pages, 2)).toEqual({ left: pages[3], right: pages[4] });
  });

  it('偶数页时最后一摊右页为空，不会越界', () => {
    const four = pages.slice(0, 4);
    expect(maxSpreadOf(four)).toBe(2);
    expect(spreadAt(four, 2)).toEqual({ left: four[3], right: null });
    expect(spreadAt(four, 99)).toEqual({ left: null, right: null });
  });

  it('空影集不会崩，页数决定最大摊序号', () => {
    expect(spreadAt([], 0)).toEqual({ left: null, right: null });
    expect(maxSpreadOf([])).toBe(0);
    expect(maxSpreadOf([page(1)])).toBe(0);
    expect(maxSpreadOf(pages)).toBe(2);
  });

  it('页面比例只改变页面形状：双页摊平是单页宽度的两倍', () => {
    expect(spreadRatioCss('portrait')).toBe('420 / 297');
    expect(spreadRatioCss('square')).toBe('2 / 1');
    expect(spreadRatioCss('landscape')).toBe('594 / 210');
    expect(reader).toContain('aspectRatio: spreadRatioCss(album.pageRatio)');
  });
});

describe('双页阅读：纸张、书脊与书口', () => {
  it('内页左右双页摊平，中央有书脊弯折', () => {
    expect(reader).toContain('className="reader-half left"');
    expect(reader).toContain('className="reader-half right"');
    expect(reader).toContain('className="reader-spine"');
    expect(reader).not.toContain('reader-endpaper');
    expect(rule('.reader-half')).toMatch(/width:\s*50%/);
    expect(rule('.reader-spine')).toMatch(/width:\s*34px/);
  });

  it('书脊只留极轻装订弧度，纸页边缘不再做层叠纸口', () => {
    expect(css).not.toContain('.reader-spread::before');
    expect(css).not.toContain('.reader-spread::after');
    expect(rule('.reader-spine')).toMatch(/rgba\(48, 46, 42, 0\.12\)/);
  });

  it('内页是纯白哑光纸，没有纤维、纹理与透墨叠加', () => {
    expect(rule('.reader-page')).toMatch(/background:\s*#ffffff/);
    expect(css).not.toContain('.reader-page::before');
    expect(css).not.toContain('.reader-page::after');
  });

  it('页面不叠加做旧磨损阴影，只靠书脊侧光分出层次', () => {
    expect(rule('.reader-page')).not.toContain('inset 0 0 40px');
    const shades = [...css.matchAll(/\.reader-half\.right::after\s*\{([^}]*)\}/g)].map((m) => m[1]);
    expect(shades.some((value) => /linear-gradient\(90deg/.test(value))).toBe(true);
    expect(reader).toContain("base.left === null ? 'is-cover'");
  });

  it('翻动纸页带正反两面，背面显示目标页内容', () => {
    expect(rule('.reader-turn-face.back')).toMatch(/rotateY\(180deg\)/);
    expect(reader).toContain('<div className="reader-turn-face front">');
    expect(reader).toContain('<div className="reader-turn-face back">');
  });

  it('封面页不显示页码，内页才显示', () => {
    expect(reader).toContain("{page.kind !== 'cover' && <span className=\"reader-page-number\">");
  });
});

describe('翻页动画期间的内容锁定', () => {
  it('向后翻：左页锁定起翻页，右页提前铺好目标页', () => {
    // 第 1 摊：左 pages[1]、右 pages[2]；翻向第 2 摊（左 pages[3]、右 pages[4]）
    const during = spreadDuringTurn(pages, 1, 'next');
    expect(during.left).toBe(pages[1]);
    expect(during.right).toBe(pages[4]);
  });

  it('向前翻：右页锁定起翻页，左页提前铺好目标页', () => {
    // 第 2 摊：左 pages[3]、右 pages[4]；翻回第 1 摊（左 pages[1]、右 pages[2]）
    const during = spreadDuringTurn(pages, 2, 'prev');
    expect(during.left).toBe(pages[1]);
    expect(during.right).toBe(pages[4]);
  });

  it('从封面翻开时左页仍为空，不会提前出现空白页', () => {
    const during = spreadDuringTurn(pages, 0, 'next');
    expect(during.left).toBeNull();
    expect(during.right).toBe(pages[2]);
  });
});
