import { describe, expect, it } from 'vitest';
import {
  WALL_POLAROID_DATE_DEFAULT_X,
  WALL_POLAROID_DATE_DEFAULT_Y,
  WALL_POLAROID_DATE_FONTS,
  WALL_POLAROID_DATE_SIZE_DEFAULT,
  clampPolaroidDatePosition,
  formatWallPolaroidDate,
  normalizePolaroidDateSize,
  normalizeWallPolaroidDate,
  polaroidDateFontSize,
  wallPolaroidDateText,
} from '../../src/shared/wall.ts';
import { DATE_FONTS, fontStack, normalizeFontFamily } from '../../src/shared/fonts.ts';

describe('随心贴：拍立得日期', () => {
  it('EXIF 日期转成相纸上的点分格式', () => {
    expect(formatWallPolaroidDate('2026-11-22T09:31:00')).toBe('2026.11.22');
    expect(formatWallPolaroidDate('2026-11-22')).toBe('2026.11.22');
    expect(formatWallPolaroidDate('')).toBeNull();
    expect(formatWallPolaroidDate('未知')).toBeNull();
  });

  it('手填日期接受常见分隔符并统一为 YYYY.MM.DD', () => {
    expect(normalizeWallPolaroidDate('2026.11.22')).toBe('2026.11.22');
    expect(normalizeWallPolaroidDate('2026-11-22')).toBe('2026.11.22');
    expect(normalizeWallPolaroidDate('2026/11/22')).toBe('2026.11.22');
    expect(normalizeWallPolaroidDate('2026.13.40')).toBeNull();
    expect(normalizeWallPolaroidDate('')).toBeNull();
  });

  it('日期位置夹在相纸 0～100，损坏时回退默认值', () => {
    expect(clampPolaroidDatePosition(-5, 50)).toBe(0);
    expect(clampPolaroidDatePosition(130, 50)).toBe(100);
    expect(clampPolaroidDatePosition(42.534, 50)).toBe(42.53);
    expect(clampPolaroidDatePosition('bad', 86)).toBe(86);
    expect(WALL_POLAROID_DATE_DEFAULT_X).toBe(50);
    expect(WALL_POLAROID_DATE_DEFAULT_Y).toBe(86);
  });

  it('未勾选不显示；手填优先；没有 EXIF 时绝不用导入日期顶替', () => {
    const photo = { takenAt: '2026-11-22T09:31:00', takenAtSource: 'exif' as const };
    expect(wallPolaroidDateText({ showDate: false, dateText: '2026.01.02' }, photo)).toBeNull();
    expect(wallPolaroidDateText({ showDate: true, dateText: '2026.01.02' }, photo)).toBe(
      '2026.01.02',
    );
    expect(wallPolaroidDateText({ showDate: true }, photo)).toBe('2026.11.22');
    // 只有文件时间时不自动显示，等待用户手填
    expect(
      wallPolaroidDateText(
        { showDate: true },
        { takenAt: '2026-11-22T09:31:00', takenAtSource: 'fileTime' },
      ),
    ).toBeNull();
    expect(wallPolaroidDateText({ showDate: true }, null)).toBeNull();
    // 没有照片信息但用户手填了，仍按手填显示
    expect(wallPolaroidDateText({ showDate: true, dateText: '2020.05.06' }, undefined)).toBe(
      '2020.05.06',
    );
  });

  it('日期字体预设换成参考图风格，并保留随性手写', () => {
    expect(WALL_POLAROID_DATE_FONTS.map((preset) => preset.id)).toEqual([
      'serif',
      'sans',
      'date-poster',
      'date-geometric',
      'date-condensed',
      'date-display',
      'date-italic',
      'date-marker',
    ]);
    expect(WALL_POLAROID_DATE_FONTS.map((preset) => preset.label)).toContain('随性手写');
  });

  it('日期专用字体全部随应用打包，旧版字体保留映射用于回显', () => {
    expect(DATE_FONTS.map((font) => font.id)).toEqual([
      'date-poster',
      'date-geometric',
      'date-condensed',
      'date-display',
      'date-italic',
      'date-marker',
      // 上一版字体不再出现在选择器里，但必须仍能解析，旧拍立得才不会突然变样
      'date-typewriter',
      'date-editorial',
      'date-deco',
      'date-hand',
    ]);
    for (const font of DATE_FONTS) {
      expect(font.bundledFile).toMatch(/^ofl\//);
      expect(font.bundledLicense).toMatch(/^ofl\//);
      expect(normalizeFontFamily(font.id)).toBe(font.id);
      // 打包字体在 CSS 里用 MR 前缀的独立族名，避免本机同名族抢先
      expect(fontStack(font.id)).toContain('MR');
    }
  });

  it('日期字号倍率默认 1，只挡 0 与负数，放大不设上限', () => {
    expect(WALL_POLAROID_DATE_SIZE_DEFAULT).toBe(1);
    expect(normalizePolaroidDateSize(undefined)).toBe(1);
    expect(normalizePolaroidDateSize(0)).toBe(1);
    expect(normalizePolaroidDateSize(-3)).toBe(1);
    expect(normalizePolaroidDateSize('bad')).toBe(1);
    expect(normalizePolaroidDateSize(2.5)).toBe(2.5);
    expect(normalizePolaroidDateSize(120)).toBe(120);
    expect(normalizePolaroidDateSize(1.23456)).toBe(1.235);
  });

  it('默认倍率下日期字号与旧版一致，放大后按倍率增长', () => {
    expect(polaroidDateFontSize(1)).toBe(11);
    expect(polaroidDateFontSize(1, 1)).toBe(11);
    expect(polaroidDateFontSize(2)).toBe(22);
    expect(polaroidDateFontSize(1, 2)).toBe(22);
    expect(polaroidDateFontSize(1, 0)).toBe(11);
    expect(polaroidDateFontSize(1, 120)).toBe(1320);
    // 小相纸仍保留 9px 下限，与旧版一致
    expect(polaroidDateFontSize(0.5)).toBe(9);
  });
});
