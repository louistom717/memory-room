import { describe, expect, it } from 'vitest';
import {
  hexToHsv,
  hsvToHex,
  normalizeHexColor,
  rgbToHex,
} from '../../src/shared/color.ts';

describe('选色盘颜色换算', () => {
  it('只接受合法的十六进制颜色并统一小写', () => {
    expect(normalizeHexColor('#FF8800')).toBe('#ff8800');
    expect(normalizeHexColor('abc')).toBe('#aabbcc');
    expect(normalizeHexColor('  #123456 ')).toBe('#123456');
    expect(normalizeHexColor('#12345')).toBeNull();
    expect(normalizeHexColor('red')).toBeNull();
    expect(normalizeHexColor(null)).toBeNull();
  });

  it('HEX 与 HSV 互相转换不丢色', () => {
    for (const hex of ['#ff0000', '#00ff00', '#0000ff', '#336699', '#f3eee2', '#1d1d1c']) {
      const hsv = hexToHsv(hex);
      expect(hsvToHex(hsv.h, hsv.s, hsv.v)).toBe(hex);
    }
  });

  it('纯色的色相落在预期区间', () => {
    expect(hexToHsv('#ff0000').h).toBeCloseTo(0);
    expect(hexToHsv('#00ff00').h).toBeCloseTo(120);
    expect(hexToHsv('#0000ff').h).toBeCloseTo(240);
    expect(hexToHsv('#ffffff').v).toBeCloseTo(100);
    expect(hexToHsv('#000000').v).toBeCloseTo(0);
  });

  it('RGB 转 HEX 会夹取越界值', () => {
    expect(rgbToHex(300, -20, 12.4)).toBe('#ff000c');
  });
});
