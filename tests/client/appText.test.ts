import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const settings = readFileSync(
  new URL('../../src/client/pages/SettingsPage.tsx', import.meta.url),
  'utf8',
);
const app = readFileSync(new URL('../../src/client/App.tsx', import.meta.url), 'utf8');
const helper = readFileSync(new URL('../../src/client/lib/appText.ts', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/base.css', import.meta.url), 'utf8');
const settingsCss = readFileSync(
  new URL('../../src/client/styles/settings.css', import.meta.url),
  'utf8',
);

describe('界面文字大小：设置入口、全站生效与内容保护', () => {
  it('“应用字体”下方提供 1.0–2.5 倍滑杆并显示当前倍率', () => {
    const font = settings.indexOf('应用字体');
    const size = settings.indexOf('文字大小');
    expect(size).toBeGreaterThan(font);
    expect(settings).toContain('id="app-text-size"');
    expect(settings).toMatch(/min=\{MIN_APP_TEXT_SCALE\}[\s\S]*?max=\{MAX_APP_TEXT_SCALE\}/);
    expect(settings).toContain('step={0.1}');
    expect(settings).toContain('{appTextScale.toFixed(1)}×');
    expect(settings).toContain('1.0 为当前字号');
    expect(settings).toContain('不改变背景图片尺寸');
    expect(settings).toContain('api.saveAppTextScale');
    expect(settingsCss).toMatch(/\.settings-text-size\s*(?:,|\{)/);
  });

  it('选择后写到根节点并持久化，1.0 倍时移除倍率', () => {
    expect(settings).toContain('applyAppTextScale(next)');
    expect(app).toContain('applyAppTextScale(appTextScale)');
    expect(helper).toContain("setProperty('--app-text-scale'");
    expect(helper).toContain("removeProperty('--app-text-scale')");
    expect(helper).toContain('factor === 1');
  });

  it('界面字号按倍率计算，内容区重置倍率保持原字号', () => {
    expect(css).toMatch(/font-size: calc\([^;]+ \* var\(--app-text-scale, 1\)\)/);
    expect(settingsCss).toMatch(/font-size: calc\([^;]+ \* var\(--app-text-scale, 1\)\)/);
    expect(css).toMatch(
      /\.album-cover,[\s\S]*?\.panel-note-text\s*\{[\s\S]*?--app-text-scale: initial/,
    );
  });

  it('只缩放文字，背景图片尺寸不随倍率变化', () => {
    expect(css).not.toMatch(/background-size:[^;]*var\(--app-text-scale/);
    expect(settingsCss).not.toMatch(/background-size:[^;]*var\(--app-text-scale/);
    expect(settingsCss).toMatch(/\.settings-page \{[^}]*background-size: cover/s);
  });
});
