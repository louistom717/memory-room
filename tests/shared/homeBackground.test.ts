import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HOME_BACKGROUND,
  HOME_BACKGROUND_PRESETS,
  homeBackgroundCss,
  homeBackgroundIsDark,
  parseHomeBackground,
  serializeHomeBackground,
} from '../../src/shared/homeBackground.ts';

describe('首页背景偏好', () => {
  it('内置几套低饱和预设，至少一套深色', () => {
    expect(HOME_BACKGROUND_PRESETS.length).toBeGreaterThanOrEqual(4);
    expect(HOME_BACKGROUND_PRESETS.every((preset) => preset.css.includes('linear-gradient'))).toBe(true);
    expect(HOME_BACKGROUND_PRESETS.some((preset) => preset.dark)).toBe(true);
  });

  it('容错解析：非法值回到默认亚麻纸', () => {
    expect(parseHomeBackground(null)).toEqual(DEFAULT_HOME_BACKGROUND);
    expect(parseHomeBackground('not json')).toEqual(DEFAULT_HOME_BACKGROUND);
    expect(parseHomeBackground(JSON.stringify({ kind: 'preset', id: 'nope' }))).toEqual(
      DEFAULT_HOME_BACKGROUND,
    );
    expect(parseHomeBackground(JSON.stringify({ kind: 'photo', photoId: '' }))).toEqual(
      DEFAULT_HOME_BACKGROUND,
    );
  });

  it('合法预设与自定义壁纸都能往返保存', () => {
    const preset = { kind: 'preset' as const, id: 'mist' };
    expect(parseHomeBackground(serializeHomeBackground(preset))).toEqual(preset);

    const photo = { kind: 'photo' as const, photoId: 'abc123' };
    expect(parseHomeBackground(serializeHomeBackground(photo))).toEqual(photo);
  });

  it('背景样式：预设用渐变，自定义壁纸走缩略图接口', () => {
    expect(homeBackgroundCss({ kind: 'preset', id: 'mist' })).toContain('linear-gradient');
    expect(homeBackgroundCss({ kind: 'photo', photoId: 'abc123' })).toContain(
      '/media/thumb/abc123/1600',
    );
  });

  it('深色预设会标记，首页据此切换文字颜色', () => {
    expect(homeBackgroundIsDark({ kind: 'preset', id: 'dusk' })).toBe(true);
    expect(homeBackgroundIsDark({ kind: 'preset', id: 'linen' })).toBe(false);
    expect(homeBackgroundIsDark({ kind: 'photo', photoId: 'abc' })).toBe(false);
  });
});
