import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const app = readFileSync(new URL('../../src/client/App.tsx', import.meta.url), 'utf8');
const backdrop = readFileSync(
  new URL('../../src/client/components/AppBackdrop.tsx', import.meta.url),
  'utf8',
);
const preference = readFileSync(
  new URL('../../src/client/lib/homeBackgroundPreference.ts', import.meta.url),
  'utf8',
);
const settings = readFileSync(
  new URL('../../src/client/pages/SettingsPage.tsx', import.meta.url),
  'utf8',
);
const baseCss = readFileSync(new URL('../../src/client/styles/base.css', import.meta.url), 'utf8');
const wallCss = readFileSync(new URL('../../src/client/styles/wall.css', import.meta.url), 'utf8');
const albumsCss = readFileSync(
  new URL('../../src/client/styles/albums.css', import.meta.url),
  'utf8',
);
const footprintCss = readFileSync(
  new URL('../../src/client/styles/footprint.css', import.meta.url),
  'utf8',
);

describe('模块页共用首页背景', () => {
  it('影集、随心贴、日历挂载全局背景，首页与设置页仍各自绘制', () => {
    expect(app).toContain("import AppBackdrop from './components/AppBackdrop.tsx'");
    expect(app).toContain("const MODULE_BACKGROUND_PATHS = ['/albums', '/wall', '/calendar'];");
    expect(app).toContain('{showAppBackdrop && <AppBackdrop />}');
    expect(app).toContain('location.pathname.startsWith(`${path}/`)');
  });

  it('自定义壁纸复用首页的固定层，预设渐变复用同一套样式', () => {
    expect(backdrop).toContain('useHomeBackgroundPreference');
    expect(backdrop).toMatch(/background\.kind === 'photo'/);
    expect(backdrop).toContain('<HomeBackdrop');
    expect(backdrop).toContain('homeBackgroundCss(background)');
    expect(backdrop).toContain('homeBackgroundIsDark(background)');
  });

  it('背景偏好读取首页同一组 localStorage，并监听切页与跨标签变化', () => {
    expect(preference).toContain('HOME_BACKGROUND_KEY');
    expect(preference).toContain('HOME_BACKGROUND_TRANSPARENCY_KEY');
    expect(preference).toContain('HOME_BACKGROUND_SCALE_KEY');
    expect(preference).toContain('HOME_BACKGROUND_OFFSET_X_KEY');
    expect(preference).toContain('HOME_BACKGROUND_OFFSET_Y_KEY');
    expect(preference).toContain("window.addEventListener('storage', sync)");
    expect(preference).toContain('HOME_BACKGROUND_EVENT');
  });

  it('设置页切换背景或调整壁纸后立即广播，其他页面无需刷新', () => {
    expect(settings).toContain(
      "import { notifyHomeBackgroundChanged } from '../lib/homeBackgroundPreference.ts';",
    );
    const choose = settings.slice(settings.indexOf('const chooseHomeBackground'));
    expect(choose.indexOf('notifyHomeBackgroundChanged()')).toBeGreaterThan(-1);
    expect(choose.indexOf('notifyHomeBackgroundChanged()')).toBeLessThan(
      choose.indexOf("toast('首页背景已更新')"),
    );
    // 大小、左右、上下、透明度四个入口都广播
    expect(settings.match(/notifyHomeBackgroundChanged\(\);/g)?.length ?? 0).toBeGreaterThanOrEqual(4);
  });

  it('背景铺在固定视口层，深色预设加纸色蒙版保证可读', () => {
    expect(baseCss).toMatch(/\.app-backdrop \{[^}]*position: fixed;[^}]*inset: 0;[^}]*z-index: 0;/s);
    expect(baseCss).toMatch(/\.app-backdrop\.app-backdrop-dark::after/);
    expect(baseCss).toMatch(/background: rgba\(247, 244, 238, 0\.62\)/);
  });

  it('随心贴与影集阅读器让出页面底色，内部墙纸书页保持原样', () => {
    expect(wallCss).toMatch(/\.wall-page \{[^}]*position: relative;[^}]*background: transparent;/s);
    expect(albumsCss).toMatch(/\.reader-shell \{[^}]*background: transparent;/s);
    // 随手贴自己的墙面与墙纸仍在 wall-canvas 上
    expect(wallCss).toMatch(/\.wall-canvas \{[^}]*background-color: #c9a877;/s);
  });

  it('足迹页地图铺满视口，保留地图自身的海陆底色', () => {
    // 地图画布每帧先整块填充海洋色（FootprintPage fillRect），页面背景不可见，
    // 强行套用只会牺牲地图可读性，因此保留原有配色。
    expect(footprintCss).toMatch(/\.footprint \{[^}]*background: #dce8eb;/s);
    expect(app).not.toContain("'/footprint'");
  });
});
