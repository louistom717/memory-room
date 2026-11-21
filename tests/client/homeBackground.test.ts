import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const home = readFileSync(new URL('../../src/client/pages/HomePage.tsx', import.meta.url), 'utf8');
const settings = readFileSync(new URL('../../src/client/pages/SettingsPage.tsx', import.meta.url), 'utf8');
const backdrop = readFileSync(
  new URL('../../src/client/components/HomeBackdrop.tsx', import.meta.url),
  'utf8',
);
const baseCss = readFileSync(new URL('../../src/client/styles/base.css', import.meta.url), 'utf8');
const homeCss = readFileSync(new URL('../../src/client/styles/home.css', import.meta.url), 'utf8');
const settingsCss = readFileSync(new URL('../../src/client/styles/settings.css', import.meta.url), 'utf8');

describe('首页背景：设置里可选、首页会应用、持久保存', () => {
  it('设置里提供预设色块与自定义壁纸导入', () => {
    expect(settings).toContain('HOME_BACKGROUND_PRESETS.map');
    expect(settings).toContain('导入自定义壁纸');
    expect(settings).toContain('accept="image/*"');
    expect(settings).toContain('api.importPhotos([file])');
    expect(settings).toContain('<h2>首页背景</h2>');
  });

  it('选择后写入本机偏好，首页读取同一个 key', () => {
    expect(settings).toContain('window.localStorage.setItem(HOME_BACKGROUND_KEY');
    expect(home).toContain('window.localStorage.getItem(HOME_BACKGROUND_KEY)');
    expect(settings).toContain('serializeHomeBackground');
    expect(home).toContain('parseHomeBackground');
  });

  it('自定义壁纸画在固定视口层，文字放大不会改变背景图片尺寸', () => {
    // 照片不再写成页面根节点的 background 简写：简写会把 fixed 重置为 scroll，
    // cover 就会跟着文字撑高的页面容器重新计算，看起来像背景被放大。
    expect(home).toContain('<HomeBackdrop');
    expect(home).toContain("background.kind === 'preset'");
    expect(settings).toContain("homeBackground.kind === 'preset'");

    // 固定层尺寸只取决于视口，与页面内容和文字倍率无关。
    expect(backdrop).toContain('className="home-backdrop"');
    expect(backdrop).toContain('homeBackgroundTransform(scale, offsetX, offsetY)');
    expect(baseCss).toMatch(/\.home-backdrop \{[^}]*position: fixed;[^}]*inset: 0;/s);
    expect(baseCss).toMatch(
      /\.home-backdrop img \{[^}]*width: 100%;[^}]*height: 100%;[^}]*object-fit: cover;/s,
    );
    expect(baseCss).not.toMatch(/\.home-backdrop[^}]*--app-text-scale/);
    expect(baseCss).not.toMatch(/\.home-backdrop[^}]*background-size/);
  });

  it('首页与设置页共用浅色蒙版，深色预设仍切换文字颜色', () => {
    expect(backdrop).toContain('homeBackgroundWash(transparency)');
    expect(backdrop).toContain('home-backdrop-wash');
    expect(baseCss).toMatch(/\.home-backdrop-wash \{[^}]*position: absolute;[^}]*inset: 0;/s);
    expect(home).toContain('homeBackgroundIsDark(background)');
    expect(homeCss).toMatch(/\.home\.home-dark/);
  });

  it('自定义壁纸提供透明度控制并持久化', () => {
    expect(settings).toContain('HOME_BACKGROUND_TRANSPARENCY_KEY');
    expect(settings).toContain('id="wallpaper-transparency"');
    expect(settings).toContain('背景图片透明度');
    expect(settings).toContain('serializeHomeBackgroundTransparency');
  });

  it('自定义壁纸提供大小、左右、上下控制，并共用本机持久化', () => {
    expect(settings).toContain('HOME_BACKGROUND_SCALE_KEY');
    expect(settings).toContain('HOME_BACKGROUND_OFFSET_X_KEY');
    expect(settings).toContain('HOME_BACKGROUND_OFFSET_Y_KEY');
    expect(settings).toContain('id="wallpaper-scale"');
    expect(settings).toContain('min={MIN_HOME_BACKGROUND_SCALE}');
    expect(settings).toContain('max={MAX_HOME_BACKGROUND_SCALE}');
    expect(settings).toContain('step={0.1}');
    expect(settings).toContain('壁纸大小');
    expect(settings).toContain('id="wallpaper-offset-x"');
    expect(settings).toContain('id="wallpaper-offset-y"');
    expect(settings).toContain('左右位置');
    expect(settings).toContain('上下位置');
    expect(settings).toContain('disabled={backgroundOffsetLimit === 0}');
    expect(settings).toContain('clampHomeBackgroundOffset');
    expect(settings).toContain('serializeHomeBackgroundScale');

    expect(home).toContain('HOME_BACKGROUND_SCALE_KEY');
    expect(home).toContain('HOME_BACKGROUND_OFFSET_X_KEY');
    expect(home).toContain('HOME_BACKGROUND_OFFSET_Y_KEY');
    expect(settingsCss).toMatch(/\.settings-wallpaper-control\s*\{/);
  });

  it('设置里的预设色块有选中态', () => {
    expect(settingsCss).toMatch(/\.home-bg-chip\.active\s*\{/);
    expect(settingsCss).toMatch(/\.home-bg-presets\s*\{/);
  });
});
