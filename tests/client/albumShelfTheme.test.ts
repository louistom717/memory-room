import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const page = readFileSync(new URL('../../src/client/pages/AlbumsPage.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

describe('书架配色方案：克制、可选、持久化', () => {
  it('提供四套配色，选中态明确，并写入全局偏好', () => {
    expect(page).toContain("const SHELF_THEME_KEY = 'memory-room.shelf-theme';");
    for (const id of ['theme-linen', 'theme-slate', 'theme-olive', 'theme-walnut']) {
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
