import { describe, expect, it } from 'vitest';
import {
  WALL_GRADIENT_DIRECTIONS,
  WALL_GRADIENT_DIRECTION_LABELS,
  normalizeWallGradient,
  wallGradientCss,
} from '../../src/shared/wall.ts';

describe('随心贴文字渐变', () => {
  it('十个方向都有中文标签', () => {
    expect(WALL_GRADIENT_DIRECTIONS).toHaveLength(10);
    for (const direction of WALL_GRADIENT_DIRECTIONS) {
      expect(WALL_GRADIENT_DIRECTION_LABELS[direction]).toBeTruthy();
    }
    expect(WALL_GRADIENT_DIRECTION_LABELS['to-left']).toBe('从右往左');
    expect(WALL_GRADIENT_DIRECTION_LABELS['to-bottom']).toBe('从上往下');
    expect(WALL_GRADIENT_DIRECTION_LABELS['from-center']).toBe('从中心向四周');
    expect(WALL_GRADIENT_DIRECTION_LABELS['to-center']).toBe('从四周向中心');
  });

  it('校验方向与两个颜色，颜色统一成小写 #rrggbb', () => {
    expect(
      normalizeWallGradient({ from: '#FFFFFF', to: '#abc123', direction: 'to-right' }),
    ).toEqual({ from: '#ffffff', to: '#abc123', direction: 'to-right' });
    // 方向不在列表内、颜色不是 #rrggbb、结构不合法都返回 null
    expect(normalizeWallGradient({ from: '#ffffff', to: '#000000', direction: 'sideways' })).toBeNull();
    expect(normalizeWallGradient({ from: '#ffffff', to: 'red', direction: 'to-right' })).toBeNull();
    expect(normalizeWallGradient({ from: '#ffffff', direction: 'to-right' })).toBeNull();
    expect(normalizeWallGradient(null)).toBeNull();
  });

  it('按方向生成 CSS：四直向、四角起、中心向外与四周向中心', () => {
    const base = { from: '#111111', to: '#eeeeee' };
    expect(wallGradientCss({ ...base, direction: 'to-left' })).toBe(
      'linear-gradient(to left, #111111, #eeeeee)',
    );
    expect(wallGradientCss({ ...base, direction: 'to-right' })).toBe(
      'linear-gradient(to right, #111111, #eeeeee)',
    );
    expect(wallGradientCss({ ...base, direction: 'to-top' })).toBe(
      'linear-gradient(to top, #111111, #eeeeee)',
    );
    expect(wallGradientCss({ ...base, direction: 'to-bottom' })).toBe(
      'linear-gradient(to bottom, #111111, #eeeeee)',
    );
    expect(wallGradientCss({ ...base, direction: 'from-top-left' })).toBe(
      'linear-gradient(to bottom right, #111111, #eeeeee)',
    );
    expect(wallGradientCss({ ...base, direction: 'from-top-right' })).toBe(
      'linear-gradient(to bottom left, #111111, #eeeeee)',
    );
    expect(wallGradientCss({ ...base, direction: 'from-bottom-right' })).toBe(
      'linear-gradient(to top left, #111111, #eeeeee)',
    );
    expect(wallGradientCss({ ...base, direction: 'from-bottom-left' })).toBe(
      'linear-gradient(to top right, #111111, #eeeeee)',
    );
    expect(wallGradientCss({ ...base, direction: 'from-center' })).toBe(
      'radial-gradient(circle at center, #111111, #eeeeee)',
    );
    // 四周向中心：中心是终点色，所以两个颜色的顺序对调
    expect(wallGradientCss({ ...base, direction: 'to-center' })).toBe(
      'radial-gradient(circle at center, #eeeeee, #111111)',
    );
    expect(wallGradientCss(undefined)).toBeUndefined();
  });
});
