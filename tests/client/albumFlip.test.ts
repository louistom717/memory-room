import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`));
  return match?.[1] ?? '';
}

describe('影集阅读器：仿真翻页', () => {
  it('翻页时旧页作为独立纸面盖在上层，动画结束后卸载', () => {
    expect(reader).toContain('className={`reader-turn driven ${turn.dir}`}');
    expect(reader).toContain('onTransitionEnd=');
    expect(reader).toContain('setTurn(null)');
    expect(reader).toContain('renderSheet(turnFront ?? null)');
    expect(reader).toContain('renderSheet(turnBack ?? null)');
  });

  it('纸页沿横向切成条带，各自绕书脊侧边缘旋转', () => {
    expect(reader).toContain('const stripWidth = `${100 / TURN_STRIP_COUNT}%`;');
    expect(reader).toContain('{build(index + 1)}');
    expect(rule('.reader-turn.next .reader-turn-strip')).toMatch(/transform-origin:\s*left center/);
    expect(rule('.reader-turn.prev .reader-turn-strip')).toMatch(/transform-origin:\s*right center/);
    expect(rule('.reader-book')).toMatch(/perspective:\s*2600px/);
  });

  it('不再用整页平直硬翻的关键帧，全部由进度驱动条带角度', () => {
    expect(css).not.toContain('@keyframes page-flip-next');
    expect(css).not.toContain('@keyframes page-flip-prev');
    expect(css).not.toContain('page-curl-face-next');
    expect(reader).toContain('transition: turn.settle ? `transform ${turn.settle}ms ${turn.easing}` : \'none\'');
  });

  it('开启减少动态效果时翻页几乎瞬时完成', () => {
    expect(css).toMatch(/prefers-reduced-motion:\s*reduce/);
    expect(css).toMatch(/\.reader-turn-strip \{\s*will-change:\s*transform/);
    expect(css).toMatch(/\.reader-turn-strip \{\s*transition-duration:\s*1ms !important/);
  });
});
