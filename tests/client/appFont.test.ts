import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const settings = readFileSync(new URL('../../src/client/pages/SettingsPage.tsx', import.meta.url), 'utf8');
const picker = readFileSync(new URL('../../src/client/components/FontPicker.tsx', import.meta.url), 'utf8');
const app = readFileSync(new URL('../../src/client/App.tsx', import.meta.url), 'utf8');
const appFont = readFileSync(new URL('../../src/client/lib/appFont.ts', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/base.css', import.meta.url), 'utf8');
const albumsCss = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

describe('应用字体：设置入口、全站生效与内容保护', () => {
  it('设置页用与影集相同的字体下拉，并额外提供“保持现状”', () => {
    expect(settings).toContain('<h2>应用字体</h2>');
    expect(settings).toContain('<FontPicker value={appFont} allowDefault');
    expect(settings).toContain('api.saveAppFont');
    expect(picker).toContain('allowDefault');
    expect(picker).toContain("export const APP_FONT_DEFAULT = 'default';");
    expect(picker).toContain('默认（保持现状）');
  });

  it('选择后写到根节点，恢复默认时移除覆盖', () => {
    expect(appFont).toContain('document.documentElement');
    expect(appFont).toContain("setProperty('--app-font'");
    expect(appFont).toContain("removeProperty('--app-font')");
    expect(app).toContain('applyAppFont(appFont)');
  });

  it('正文、标题与导航等界面元素跟随应用字体', () => {
    expect(css).toMatch(/body\s*\{[\s\S]*?font-family: var\(--app-font, var\(--sans\)\)/);
    expect(css).toMatch(/h1,\s*h2,\s*h3,\s*h4\s*\{[\s\S]*?font-family: var\(--app-font, var\(--serif\)\)/);
    expect(css).toMatch(/\.topbar-name\s*\{[\s\S]*?font-family: var\(--app-font, var\(--serif\)\)/);
    expect(albumsCss).toMatch(/\.pick-empty\s*\{[\s\S]*?font-family: var\(--app-font, var\(--serif\)\)/);
  });

  it('影集、便签、拍立得等内容区把应用字体重置为无效，保留各自字体', () => {
    for (const selector of [
      '.album-cover,',
      '.album-page,',
      '.layout-text,',
      '.preview-caption,',
      '.note-item,',
      '.note-sheet-text,',
      '.wall-note,',
      '.wall-polaroid,',
      '.home-note,',
      '.postcard,',
      '.panel-note-text',
    ]) {
      expect(css).toContain(selector);
    }
    expect(css).toMatch(/\.[\s\S]*?--app-font: initial;/);
  });
});
