import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { OPEN_BOOK_DURATION } from '../../src/shared/albumSpine.ts';

const page = readFileSync(new URL('../../src/client/pages/AlbumsPage.tsx', import.meta.url), 'utf8');
const component = readFileSync(new URL('../../src/client/components/BookOpening.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

describe('开书转场', () => {
  it('总时长固定 600ms，结束后直接进入阅读', () => {
    expect(OPEN_BOOK_DURATION).toBe(600);
    expect(page).toContain('}, OPEN_BOOK_DURATION);');
    expect(page).toContain('navigate(`/albums/${album.id}`)');
    expect(page).toContain('<BookOpening');
    expect(page).toContain('setOpening(null)');
  });

  it('从书脊实际位置出发，终点是双页主体尺寸', () => {
    expect(page).toContain('event.currentTarget.getBoundingClientRect()');
    expect(component).toContain('--open-top');
    expect(component).toContain('--open-target-width');
    expect(component).toContain('window.innerWidth');
    expect(component).toContain('window.innerHeight');
    expect(component).toContain('book-opening-page left');
    expect(component).toContain('book-opening-page right');
  });

  it('三阶段同步推进：位移放大、转俯视、翻开封面', () => {
    expect(css).toMatch(/\.book-opening \{[^}]*animation: book-open-stage/s);
    expect(css).toMatch(/\.book-opening-book \{[^}]*animation: book-open-tilt/s);
    expect(css).toMatch(/\.book-opening-cover \{[^}]*animation: book-open-cover/s);
    expect(css).toMatch(/@keyframes book-open-stage \{[\s\S]*45%[\s\S]*100%/);
    expect(css).toMatch(/@keyframes book-open-tilt \{[\s\S]*rotateX\(52deg\)/);
    expect(css).toMatch(/@keyframes book-open-cover \{[\s\S]*rotateY\(-158deg\)/);
  });

  it('不出现黑屏转场，阅读页淡入接住', () => {
    expect(component).not.toContain('#000');
    expect(css).not.toMatch(/\.book-opening \{[^}]*background:\s*(#000|black)/s);
    expect(css).toMatch(/\.reader-shell \{[^}]*animation: reader-enter/s);
    expect(page).toContain("prefers-reduced-motion: reduce");
  });

  it('触屏先抽出，再点一次才开书', () => {
    expect(page).toContain('touchArmed.current !== album.id');
    expect(page).toContain('触屏第一下只抽出，第二下才进入阅读');
  });
});
