import { describe, expect, it } from 'vitest';
import {
  WALL_POLAROID_DATE_DEFAULT_X,
  WALL_POLAROID_DATE_DEFAULT_Y,
  WALL_POLAROID_DATE_FONTS,
  clampPolaroidDatePosition,
  formatWallPolaroidDate,
  normalizeWallPolaroidDate,
  wallPolaroidDateText,
} from '../../src/shared/wall.ts';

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

  it('提供常规、简洁、手写、楷体几种日期字体预设', () => {
    expect(WALL_POLAROID_DATE_FONTS.map((preset) => preset.id)).toEqual([
      'serif',
      'sans',
      'fz-shuti',
      'st-kaiti',
    ]);
  });
});
