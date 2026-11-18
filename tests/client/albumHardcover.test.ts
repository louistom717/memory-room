import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');
const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');

function block(selector: string): string {
  const at = css.indexOf(selector);
  expect(at).toBeGreaterThan(-1);
  const open = css.indexOf('{', at);
  const close = css.indexOf('}', open);
  return css.slice(open + 1, close);
}

describe('影集翻页：硬壳精装半翻质感', () => {
  it('书脊与纸页厚度独立成形，翻页时仍然保留 3D 旋转', () => {
    expect(block('.reader-spread::before')).toMatch(/repeating-linear-gradient/);
    expect(css).toMatch(/\.reader-spread::before \{[^}]*left: -7px/s);
    expect(css).toMatch(/\.reader-spread::after \{[^}]*right: -7px/s);
    expect(block('.reader-spine')).toContain('linear-gradient');

    expect(css).toContain('@keyframes page-flip-next');
    expect(css).toContain('rotateY(-168deg)');
    expect(block('.reader-turn.next')).toContain('800ms');
    expect(reader).toContain('reader-turn');
  });

  it('页面是哑光纸质感，并叠一层均匀冷光', () => {
    const paper = block('.reader-page::before');
    expect(paper).toContain('repeating-linear-gradient');
    expect(paper).toMatch(/rgba\(205, 220, 234/);
    expect(paper).toContain('pointer-events: none');
  });

  it('翻起的书页在自由边出现卷曲高光与圆角厚度', () => {
    expect(css).toContain('@keyframes page-curl-next');
    expect(css).toContain('@keyframes page-curl-prev');
    expect(block('.reader-turn.next::before')).toContain('border-radius');
    expect(block('.reader-turn.next::before')).toContain('animation: page-curl-next');
    expect(block('.reader-turn.prev::before')).toContain('animation: page-curl-prev');
  });

  it('减弱动效偏好下卷曲与翻页都不做长动画', () => {
    const reduced = css.slice(css.indexOf('prefers-reduced-motion: reduce'));
    expect(reduced).toContain('.reader-turn::before');
    expect(reduced).toContain('animation-duration: 1ms');
  });
});
