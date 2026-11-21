import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const home = readFileSync(new URL('../../src/client/pages/HomePage.tsx', import.meta.url), 'utf8');
const settings = readFileSync(new URL('../../src/client/pages/SettingsPage.tsx', import.meta.url), 'utf8');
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

  it('首页把背景真正画出来，照片壁纸有可读性蒙版', () => {
    expect(home).toContain("'--home-wash': String(homeBackgroundWash(backgroundTransparency))");
    expect(homeCss).toMatch(
      /\.home\.home-bg-photo::before\s*\{[^}]*background:\s*rgba\(249, 246, 239, var\(--home-wash, 0\.72\)\)/s,
    );
    expect(homeCss).toMatch(/\.home\.home-dark/);
  });

  it('自定义壁纸提供透明度滑杆，首页与设置页共用同一个持久化值', () => {
    expect(settings).toContain('HOME_BACKGROUND_TRANSPARENCY_KEY');
    expect(settings).toContain('id="wallpaper-transparency"');
    expect(settings).toMatch(/type="range"[\s\S]*?min=\{0\}[\s\S]*?max=\{100\}/);
    expect(settings).toContain('背景图片透明度');
    expect(settings).toContain("'--home-wash': String(homeBackgroundWash(backgroundTransparency))");
    expect(settingsCss).toMatch(/--home-wash, 0\.72/);
    expect(settingsCss).toMatch(/\.settings-transparency,\s*\.settings-text-size\s*\{/);
  });

  it('设置里的预设色块有选中态', () => {
    expect(settingsCss).toMatch(/\.home-bg-chip\.active\s*\{/);
    expect(settingsCss).toMatch(/\.home-bg-presets\s*\{/);
  });
});
