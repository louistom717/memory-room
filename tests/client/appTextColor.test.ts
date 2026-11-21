import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const settings = readFileSync(new URL('../../src/client/pages/SettingsPage.tsx', import.meta.url), 'utf8');
const app = readFileSync(new URL('../../src/client/App.tsx', import.meta.url), 'utf8');
const appTextColor = readFileSync(
  new URL('../../src/client/lib/appTextColor.ts', import.meta.url),
  'utf8',
);
const css = readFileSync(new URL('../../src/client/styles/base.css', import.meta.url), 'utf8');
const albumsCss = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

describe('界面文字颜色：设置入口、全站生效与内容保护', () => {
  it('设置页复用同一套选色盘，并提供恢复默认颜色', () => {
    expect(settings).toContain('<h2>文字颜色</h2>');
    expect(settings).toContain('<ColorPicker');
    expect(settings).toContain('恢复默认颜色');
    expect(settings).toContain('.saveAppTextColor(next)');
    expect(settings).toContain('appTextColor ?? APP_TEXT_COLOR_FALLBACK');
  });

  it('选择后写到根节点，恢复默认时移除覆盖', () => {
    expect(appTextColor).toContain('document.documentElement');
    expect(appTextColor).toContain("setProperty('--app-text-color'");
    expect(appTextColor).toContain("removeProperty('--app-text-color')");
    expect(app).toContain('applyAppTextColor(appTextColor)');
  });

  it('正文、按钮等界面文字跟随应用文字颜色', () => {
    expect(css).toMatch(/body\s*\{[\s\S]*?color: var\(--app-text-color, var\(--ink\)\)/);
    expect(css).toMatch(/\.btn\.ghost\s*\{[\s\S]*?color: var\(--app-text-color, var\(--ink\)\)/);
    expect(css).toMatch(/\.icon-btn\s*\{[\s\S]*?color: var\(--app-text-color, var\(--ink\)\)/);
    expect(albumsCss).toContain('color: var(--app-text-color, var(--muted))');
  });

  it('影集、便签、拍立得等内容区把应用文字颜色重置为无效，保留各自配色', () => {
    expect(css).toMatch(
      /\.album-cover,[\s\S]*?\.panel-note-text\s*\{[\s\S]*?--app-text-color: initial;/,
    );
  });
});
