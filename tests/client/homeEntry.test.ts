import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../../src/client/styles/home.css', import.meta.url), 'utf8');

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  return match?.[1] ?? '';
}

describe('首页个人作品展入口不遮挡文字', () => {
  it('画框固定在右上角，不再用居中定位压住标题', () => {
    const gallery = rule('.entry-gallery');
    expect(gallery).toMatch(/right:\s*24px/);
    expect(gallery).toMatch(/top:\s*44px/);
    expect(gallery).not.toMatch(/left:\s*50%/);
    expect(gallery).not.toMatch(/translate\(-50%,\s*-50%\)/);
  });

  it('入口文字层级高于装饰画框', () => {
    const text = rule('.entry-top,\n.entry h2,\n.entry-desc');
    expect(text).toMatch(/position:\s*relative/);
    expect(text).toMatch(/z-index:\s*2/);
  });
});
