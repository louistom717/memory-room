import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const page = readFileSync(
  new URL('../../src/client/pages/SettingsPage.tsx', import.meta.url),
  'utf8',
);
const css = readFileSync(new URL('../../src/client/styles/settings.css', import.meta.url), 'utf8');

describe('设置页同步首页背景', () => {
  it('根节点用当前背景决定样式类与内联背景', () => {
    expect(page).toMatch(/settings-bg-\$\{homeBackground\.kind\}/);
    expect(page).toMatch(/homeBackgroundIsDark\(homeBackground\)/);
    expect(page).toContain('<HomeBackdrop');
    expect(page).toMatch(/homeBackground\.kind === 'preset'[\s\S]*?homeBackgroundCss\(homeBackground\)/);
  });

  it('选中背景后先更新状态再提示，选完立刻看到效果', () => {
    const start = page.indexOf('const chooseHomeBackground');
    const block = page.slice(start, start + 460);
    const setState = block.indexOf('setHomeBackground(background)');
    expect(setState).toBeGreaterThan(-1);
    expect(setState).toBeLessThan(block.indexOf("toast('首页背景已更新')"));
  });

  it('换壁纸只用本次上传回传的照片 id，不取最新导入的照片', () => {
    const start = page.indexOf('const importWallpaper');
    const block = page.slice(start, start + 700);
    expect(block).toContain('job.photoIds');
    expect(block).not.toContain('recentPhotos[0]');
    expect(block).not.toContain('api.home()');
  });

  it('自定义壁纸复用同一套样式函数，不在设置页重复拼 URL', () => {
    expect(page).not.toMatch(/\/media\/thumb/);
    expect(page).toMatch(/homeBackgroundCss/);
  });

  it('深色预设下设置页文字、分隔线、路径块都换成浅色', () => {
    expect(css).toContain('.settings-page.settings-dark {');
    expect(css).toMatch(/\.settings-page\.settings-dark \.settings-lead/);
    expect(css).toMatch(/\.settings-page\.settings-dark \.settings-path/);
    expect(css).toMatch(/\.settings-page\.settings-dark \.settings-block/);
    expect(css).toMatch(/border-top-color: rgba\(242, 238, 230, 0\.22\)/);
  });

  it('自定义壁纸铺满时由固定层加浅色蒙版，保证深色文字可读', () => {
    const backdrop = readFileSync(
      new URL('../../src/client/components/HomeBackdrop.tsx', import.meta.url),
      'utf8',
    );
    const baseCss = readFileSync(
      new URL('../../src/client/styles/base.css', import.meta.url),
      'utf8',
    );
    expect(backdrop).toContain('home-backdrop-wash');
    expect(backdrop).toMatch(/rgba\(249, 246, 239, \$\{homeBackgroundWash\(transparency\)\}\)/);
    expect(baseCss).toMatch(/\.home-backdrop \{[^}]*position: fixed;[^}]*inset: 0;/s);
    expect(baseCss).toMatch(/\.home-backdrop-wash \{[^}]*position: absolute;[^}]*inset: 0;/s);
    expect(css).toMatch(/\.settings-page\.settings-bg-photo \.settings-inner \{\s*position: relative;\s*z-index: 1;/);
  });
});
