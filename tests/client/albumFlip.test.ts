import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  return match?.[1] ?? '';
}

function keyframes(name: string): string {
  const match = css.match(new RegExp(`@keyframes\\s+${name}\\s*\\{([\\s\\S]*?)\\n\\}`));
  return match?.[1] ?? '';
}

describe('影集阅读器：仿真翻页', () => {
  it('翻页时旧页作为独立纸面盖在上层，动画结束后卸载', () => {
    expect(reader).toContain('className={`reader-turn driven ${turn.dir}`}');
    expect(reader).toContain('onTransitionEnd={(event) =>');
    expect(reader).toContain('setTurn(null)');
    expect(reader).toContain('renderSheet(turnFront ?? null)');
    expect(reader).toContain('renderSheet(turnBack ?? null)');
    expect(reader).toContain('turnAngle(turn.progress, turn.dir)');
  });

  it('前后翻页分别绕左、右书脊做 3D 旋转', () => {
    expect(rule('.reader-turn.next')).toMatch(/transform-origin:\s*left center/);
    expect(rule('.reader-turn.prev')).toMatch(/transform-origin:\s*right center/);
    expect(keyframes('page-flip-next')).toMatch(/rotateY\(-168deg\)/);
    expect(keyframes('page-flip-prev')).toMatch(/rotateY\(168deg\)/);
    expect(rule('.reader-book')).toMatch(/perspective:\s*2600px/);
  });

  it('翻动时带纸张阴影，且不再使用旧的淡入位移动画', () => {
    expect(css).toContain('page-shade');
    expect(css).not.toContain('@keyframes page-next');
    expect(css).not.toContain('@keyframes page-prev');
  });

  it('开启减少动态效果时翻页几乎瞬时完成', () => {
    expect(css).toMatch(/prefers-reduced-motion:\s*reduce/);
    expect(rule('.reader-turn.next')).toMatch(/animation:\s*page-flip-next\s+680ms/);
  });
});
