import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HOME_BACKGROUND,
  DEFAULT_HOME_BACKGROUND_SCALE,
  DEFAULT_HOME_BACKGROUND_TRANSPARENCY,
  HOME_BACKGROUND_PRESETS,
  MAX_HOME_BACKGROUND_SCALE,
  MIN_HOME_BACKGROUND_SCALE,
  clampHomeBackgroundOffset,
  homeBackgroundCss,
  homeBackgroundIsDark,
  homeBackgroundOffsetLimit,
  homeBackgroundPhotoUrl,
  homeBackgroundTransform,
  homeBackgroundWash,
  parseHomeBackground,
  parseHomeBackgroundOffset,
  parseHomeBackgroundScale,
  parseHomeBackgroundTransparency,
  serializeHomeBackground,
  serializeHomeBackgroundOffset,
  serializeHomeBackgroundScale,
  serializeHomeBackgroundTransparency,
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

  it('自定义壁纸透明度默认 50%，容错并夹紧在 0–100', () => {
    expect(parseHomeBackgroundTransparency(null)).toBe(DEFAULT_HOME_BACKGROUND_TRANSPARENCY);
    expect(parseHomeBackgroundTransparency('not a number')).toBe(50);
    expect(parseHomeBackgroundTransparency('-20')).toBe(0);
    expect(parseHomeBackgroundTransparency('180')).toBe(100);
    expect(parseHomeBackgroundTransparency('36.6')).toBe(37);
    expect(parseHomeBackgroundTransparency(serializeHomeBackgroundTransparency(72))).toBe(72);
  });

  it('50% 对应现行 0.72 蒙版，0% 完全露出图片，100% 完全盖住', () => {
    expect(homeBackgroundWash(50)).toBeCloseTo(0.72, 5);
    expect(homeBackgroundWash(0)).toBe(0);
    expect(homeBackgroundWash(100)).toBe(1);
    expect(homeBackgroundWash(25)).toBeCloseTo(0.36, 5);
  });

  it('自定义壁纸的图片地址只对照片背景生效', () => {
    expect(homeBackgroundPhotoUrl({ kind: 'photo', photoId: 'abc' })).toBe(
      '/media/thumb/abc/1600',
    );
    expect(homeBackgroundPhotoUrl({ kind: 'preset', id: 'linen' })).toBeNull();
  });

  it('壁纸大小默认 1 倍，夹紧在 1–4 倍并保留两位小数', () => {
    expect(DEFAULT_HOME_BACKGROUND_SCALE).toBe(1);
    expect(MIN_HOME_BACKGROUND_SCALE).toBe(1);
    expect(MAX_HOME_BACKGROUND_SCALE).toBe(4);
    expect(parseHomeBackgroundScale(null)).toBe(1);
    expect(parseHomeBackgroundScale('bad')).toBe(1);
    expect(parseHomeBackgroundScale('0.2')).toBe(1);
    expect(parseHomeBackgroundScale('8')).toBe(4);
    expect(parseHomeBackgroundScale('2.345')).toBe(2.35);
    expect(parseHomeBackgroundScale(serializeHomeBackgroundScale(3.1))).toBe(3.1);
  });

  it('平移余量随大小变化：1 倍为 0，2 倍为 ±50%，4 倍为 ±150%', () => {
    expect(homeBackgroundOffsetLimit(1)).toBe(0);
    expect(homeBackgroundOffsetLimit(2)).toBe(50);
    expect(homeBackgroundOffsetLimit(4)).toBe(150);
    expect(parseHomeBackgroundOffset('-999')).toBe(-150);
    expect(parseHomeBackgroundOffset('999')).toBe(150);
    expect(parseHomeBackgroundOffset('bad')).toBe(0);
    expect(clampHomeBackgroundOffset(80, 2)).toBe(50);
    expect(clampHomeBackgroundOffset(-80, 2)).toBe(-50);
    expect(clampHomeBackgroundOffset(30, 1)).toBe(0);
    expect(parseHomeBackgroundOffset(serializeHomeBackgroundOffset(-24))).toBe(-24);
  });

  it('transform 先缩放再平移，并按倍率夹紧保证不露白边', () => {
    expect(homeBackgroundTransform(1, 50, 50)).toBe('translate(0%, 0%) scale(1)');
    expect(homeBackgroundTransform(2, 50, -30)).toBe('translate(50%, -30%) scale(2)');
    expect(homeBackgroundTransform(2, 999, -999)).toBe('translate(50%, -50%) scale(2)');
    expect(homeBackgroundTransform(4, 120, 0)).toBe('translate(120%, 0%) scale(4)');
  });
});
