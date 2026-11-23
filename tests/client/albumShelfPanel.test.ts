import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

const THEMES = [
  'theme-linen',
  'theme-slate',
  'theme-olive',
  'theme-walnut',
  'theme-night',
  'theme-moss',
];

describe('书架配色：底板与卡片背后的矩形同时着色', () => {
  it('书架面板本身使用面板色，而不是只染底部隔板', () => {
    const shelfRule = css.match(/\.shelf\s*\{([^}]*)\}/s)?.[1] ?? '';
    expect(shelfRule).toContain('var(--shelf-panel-1)');
    expect(shelfRule).toContain('var(--shelf-panel-2)');
    expect(shelfRule).toContain('background: linear-gradient');
    expect(shelfRule).toContain('var(--shelf-panel-edge)');
  });

  it('四套配色都同时定义面板色与隔板色，色系一致', () => {
    for (const theme of THEMES) {
      const rule = css.match(new RegExp(`\\.shelf\\.${theme}\\s*\\{([^}]*)\\}`, 's'))?.[1] ?? '';
      expect(rule).toContain('--shelf-board-1');
      expect(rule).toContain('--shelf-panel-1');
      expect(rule).toContain('--shelf-panel-2');
      expect(rule).toContain('--shelf-panel-edge');
    }
    // 仍是平面卡片：不引入透视或拟物书架
    expect(css).not.toContain('perspective');
  });
});
