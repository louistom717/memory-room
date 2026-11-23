import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrastRatio } from '../../src/shared/appTextColor.ts';

const page = readFileSync(new URL('../../src/client/pages/AlbumsPage.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

const THEMES = [
  'theme-linen',
  'theme-slate',
  'theme-olive',
  'theme-walnut',
  'theme-night',
  'theme-moss',
];
const DARK_THEMES = ['theme-night', 'theme-moss'];

describe('书架配色方案：克制、可选、持久化', () => {
  it('提供六套配色（四浅两深），选中态明确，并写入全局偏好', () => {
    expect(page).toContain("const SHELF_THEME_KEY = 'memory-room.shelf-theme';");
    for (const id of THEMES) {
      expect(page).toContain(`'${id}'`);
      expect(css).toMatch(new RegExp(`\\.shelf\\.${id}\\s*\\{`));
    }
    expect(page).toContain('window.localStorage.setItem(SHELF_THEME_KEY, theme)');
    expect(page).toContain('aria-pressed={shelfTheme === theme.id}');
    expect(page).toContain('className={`shelf ${shelfTheme}`}');
  });

  it('配色只改隔板与投影变量，卡片与纸张仍是平面质感', () => {
    expect(css).toMatch(/\.shelf\s*\{[^}]*--shelf-board-1/s);
    expect(css).toMatch(/\.shelf-board\s*\{[^}]*var\(--shelf-board-1\)/s);
    expect(css).not.toContain('.shelf-look');
    expect(css).not.toContain('.book-spine');
    expect(css).not.toContain('perspective');
  });
});

describe('书架深色主题：取色可读、控制台可选', () => {
  it('两套深色方案都出现在取色控制台，并沿用同一套持久化', () => {
    expect(page).toContain("{ id: 'theme-night', label: '墨夜' }");
    expect(page).toContain("{ id: 'theme-moss', label: '深苔' }");
    for (const id of DARK_THEMES) {
      expect(css).toMatch(new RegExp(`\\.shelf-theme-dot\\.${id}\\s*\\{`));
    }
  });

  it('深色面板与浅色标题对比度达到 4.5:1，标题与操作文字同步换色', () => {
    for (const id of DARK_THEMES) {
      const rule = css.match(new RegExp(`\\.shelf\\.${id}\\s*\\{([^}]*)\\}`))?.[1] ?? '';
      const panel = rule.match(/--shelf-panel-1:\s*(#[0-9a-f]{6})/i)?.[1] ?? '';
      const ink = rule.match(/--shelf-ink:\s*(#[0-9a-f]{6})/i)?.[1] ?? '';
      expect(panel).not.toBe('');
      expect(ink).not.toBe('');
      expect(contrastRatio(ink, panel)).toBeGreaterThanOrEqual(4.5);
      expect(css).toMatch(new RegExp(`\\.shelf\\.${id} \\.album-caption h3`));
      expect(css).toMatch(new RegExp(`\\.shelf\\.${id} \\.album-actions \\.btn\\.text`));
    }
  });
});
