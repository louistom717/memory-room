import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BOUNCE_DURATION, settleDuration } from '../../src/shared/readerGesture.ts';

const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');
const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');

function block(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  expect(match).not.toBeNull();
  return match?.[1] ?? '';
}

function transitionDurations(selector: string): number[] {
  const source = block(selector);
  return [...source.matchAll(/(\d+(?:\.\d+)?)ms/g)].map((match) => Number(match[1]));
}

describe('全局约束：写实纸张、短动效、无突兀跳变', () => {
  it('书架与封面等界面过渡保持短促，拖拽回弹按 300ms 规范', () => {
    for (const selector of ['.shelf', '.shelf-texture', '.cover-preset']) {
      const durations = transitionDurations(selector);
      expect(durations.length).toBeGreaterThan(0);
      for (const ms of durations) expect(ms).toBeLessThanOrEqual(200);
    }
    expect(settleDuration(0)).toBe(BOUNCE_DURATION);
    expect(settleDuration(10)).toBe(BOUNCE_DURATION);
  });

  it('阅读页始终保持纯白哑光纸，翻页时阴影随角度一起更新', () => {
    const readerCss = css.slice(css.indexOf('/* ---------- 阅读器 ---------- */'));
    expect(readerCss).not.toContain('repeating-linear-gradient');
    expect(css).toMatch(/\.reader-page \{[^}]*background:\s*#ffffff/s);
    expect(css).toContain('box-shadow');
    expect(reader).toContain('setSpread(target)');
    expect(reader).toContain('onPointerUp={onPointerUp}');
    expect(reader).toContain('transition: turn.settle');
  });

  it('翻页释放时长来自统一的缓动参数，不会出现瞬跳', () => {
    expect(reader).toContain('const duration = TURN_DURATION;');
    expect(reader).toContain('completeDuration(elapsed)');
    expect(reader).toContain('const easing = complete ? TURN_EASING : BOUNCE_EASING;');
  });
});
