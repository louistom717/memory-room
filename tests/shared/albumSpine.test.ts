import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  SHELF_HOVER_DELAY,
  SHELF_PULL_DURATION,
  SPINE_STYLES,
  SPINE_STYLE_IDS,
  albumSpineLook,
  spineCssVars,
  spineStyleForCover,
} from '../../src/shared/albumSpine.ts';
import type { Album } from '../../src/shared/types.ts';

const page = readFileSync(new URL('../../src/client/pages/AlbumsPage.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

function album(overrides: Partial<Album> = {}): Album {
  return {
    id: 'album-1',
    title: '海边的夏天',
    coverPhotoId: 'p1',
    photoIds: ['p1', 'p2', 'p3', 'p4'],
    stylePreset: 'editorial',
    typography: { titleFont: 'serif', bodyPosition: 'bottom', bodySize: 'md' },
    layout: null,
    pageRatio: 'portrait',
    coverPreset: 'travel',
    spineTexts: [
      { id: 'a', slot: 'author', text: '张三' },
      { id: 'e', slot: 'issue', text: '  ' },
      { id: 'p', slot: 'publisher', text: '远山出版社' },
    ],
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
    lastExportAt: null,
    ...overrides,
  };
}

describe('书脊五套风格', () => {
  it('与封面风格一一对应，颜色、字体各自不同', () => {
    expect(SPINE_STYLE_IDS).toHaveLength(5);
    expect(SPINE_STYLE_IDS.map((id) => SPINE_STYLES[id].label)).toEqual([
      '经典旅行地理',
      '极简文艺摄影',
      '现代生活方式',
      '黑白人文纪实',
      '轻学术人文',
    ]);
    expect(SPINE_STYLES.travel.fontFamily).toBe('serif');
    expect(SPINE_STYLES.minimal.fontFamily).toBe('sans');
    expect(SPINE_STYLES.lifestyle.fontFamily).toBe('sans');
    expect(SPINE_STYLES.bw.tones[0]).toMatch(/^#[0-9a-f]{6}$/i);
    expect(SPINE_STYLES.academic.tones.length).toBeGreaterThan(1);
  });

  it('封面五套版式与书脊五套风格一一对应', () => {
    expect(spineStyleForCover('travel')).toBe('travel');
    expect(spineStyleForCover('minimal')).toBe('minimal');
    expect(spineStyleForCover('lifestyle')).toBe('lifestyle');
    expect(spineStyleForCover('bw')).toBe('bw');
    expect(spineStyleForCover('academic')).toBe('academic');
    expect(spineStyleForCover(undefined)).toBe('travel');
  });
});

describe('书脊尺寸与文字', () => {
  it('同一本影集的书脊稳定，不随刷新跳动', () => {
    expect(albumSpineLook(album(), 2)).toEqual(albumSpineLook(album(), 2));
  });

  it('页数越多书脊越厚，并保持在合理范围内', () => {
    const thin = albumSpineLook(album({ photoIds: ['p1', 'p2'], layout: null }));
    const thick = albumSpineLook(
      album({
        layout: Array.from({ length: 18 }, (_, index) => ({ id: `page-${index}`, elements: [] })),
      }),
    );
    expect(thick.width).toBeGreaterThan(thin.width);
    expect(thin.width).toBeGreaterThanOrEqual(22);
    expect(thick.width).toBeLessThanOrEqual(54);
  });

  it('相邻书的高低轻微错落', () => {
    const heights = [0, 1, 2].map((index) => albumSpineLook(album(), index).height);
    expect(new Set(heights).size).toBeGreaterThan(1);
    for (const height of heights) {
      expect(height).toBeGreaterThanOrEqual(186);
      expect(height).toBeLessThanOrEqual(236);
    }
  });

  it('书名取自影集标题，空白书脊文字不渲染', () => {
    const look = albumSpineLook(album({ title: ' 山与海 ' }));
    expect(look.title).toBe('山与海');
    expect(look.lines.map((line) => line.text)).toEqual(['张三', '远山出版社']);
  });

  it('书脊配色与字号通过 CSS 变量输出', () => {
    const look = albumSpineLook(album());
    const vars = spineCssVars(look);
    expect(vars['--spine-width']).toBe(`${look.width}px`);
    expect(vars['--spine-height']).toBe(`${look.height}px`);
    expect(vars['--spine-bg']).toBe(look.tone);
    expect(vars['--spine-font']).toBe('var(--serif)');
    expect(vars['--spine-pull']).toBe(`${look.width / 2}px`);
  });
});

describe('悬浮抽出', () => {
  it('停留 100ms 才触发，抽出与复位都是 200ms', () => {
    expect(SHELF_HOVER_DELAY).toBe(100);
    expect(SHELF_PULL_DURATION).toBe(200);
    expect(page).toContain('schedulePull(album.id)');
    expect(page).toContain('setPulledId(id)');
    expect(page).toContain('pulledId === album.id ? \'is-pulled\' : \'\'');
    expect(page).toContain("event.pointerType === 'touch'");
    expect(page).toContain('onPointerLeave={() => {');
    expect(page).toContain('releasePull(album.id)');
  });

  it('抽出距离是自身厚度的一半，提亮 7%，投影加深', () => {
    const pulled = css.match(/\.shelf-book\.is-pulled \.book-spine \{[^}]*\}/s)?.[0] ?? '';
    expect(pulled).toMatch(/translate3d\(0, 4px, var\(--spine-pull/);
    expect(pulled).toMatch(/brightness\(1\.07\)/);
    expect(pulled).toMatch(/box-shadow:[\s\S]*rgba\(20, 16, 12, 0\.95\)/);
    expect(css).toMatch(/\.book-spine \{[^}]*transform 200ms ease-out/s);
    expect(css).toMatch(/\.shelf-book\.is-pulled \.book-shelf-shadow \{[^}]*scaleX\(1\.16\)/s);
  });

  it('只有被悬浮的那本变，相邻书不带位移', () => {
    // 状态是单个 id，而不是一组书
    expect(page).toContain('const [pulledId, setPulledId] = useState<string | null>(null)');
    expect(page).not.toContain('.shelf-book:hover .book-spine');
    expect(css).not.toMatch(/\.shelf-book:hover \.book-spine/);
  });
});

describe('书架上的书脊陈列', () => {
  it('每本书渲染书脊与竖排书名，不再展示封面正面', () => {
    expect(page).toContain('albumSpineLook(album, index)');
    expect(page).toContain('className="book-spine"');
    expect(page).toContain('book-spine-title');
    expect(page).toContain('spineCssVars(spine)');
    expect(page).not.toContain('album-cover');
    expect(page).not.toContain('coverPhotoId ? (');
  });

  it('书脊有书立点缀与柔和投影', () => {
    expect(page).toContain('shelf-bookend');
    expect(page).toContain('book-shelf-shadow');
    expect(css).toMatch(/\.book-spine-title \{[^}]*writing-mode: vertical-rl/s);
    expect(css).toMatch(/\.book-shelf-shadow \{[^}]*radial-gradient/s);
    expect(css).toMatch(/\.shelf-bookend \{[^}]*linear-gradient/s);
  });
});
