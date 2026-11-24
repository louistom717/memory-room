import { describe, expect, it } from 'vitest';
import {
  WALL_GRADIENT_DIRECTIONS,
  WALL_GRADIENT_DIRECTION_LABELS,
  normalizeWallGradient,
  wallGradientColorAt,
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

describe('渐变取色（PDF 逐字近似的几何依据）', () => {
  const bw = { from: '#000000', to: '#ffffff' };

  it('四条直向在两端点取到起止色', () => {
    expect(wallGradientColorAt({ ...bw, direction: 'to-right' }, 0, 0.5)).toBe('#000000');
    expect(wallGradientColorAt({ ...bw, direction: 'to-right' }, 1, 0.5)).toBe('#ffffff');
    expect(wallGradientColorAt({ ...bw, direction: 'to-left' }, 0, 0.5)).toBe('#ffffff');
    expect(wallGradientColorAt({ ...bw, direction: 'to-left' }, 1, 0.5)).toBe('#000000');
    expect(wallGradientColorAt({ ...bw, direction: 'to-top' }, 0.5, 0)).toBe('#ffffff');
    expect(wallGradientColorAt({ ...bw, direction: 'to-top' }, 0.5, 1)).toBe('#000000');
    expect(wallGradientColorAt({ ...bw, direction: 'to-bottom' }, 0.5, 0)).toBe('#000000');
    expect(wallGradientColorAt({ ...bw, direction: 'to-bottom' }, 0.5, 1)).toBe('#ffffff');
    expect(wallGradientColorAt({ ...bw, direction: 'to-right' }, 0.5, 0.5)).toBe('#808080');
  });

  it('四个角起方向在对应角点取到起止色', () => {
    expect(wallGradientColorAt({ ...bw, direction: 'from-top-left' }, 0, 0)).toBe('#000000');
    expect(wallGradientColorAt({ ...bw, direction: 'from-top-left' }, 1, 1)).toBe('#ffffff');
    expect(wallGradientColorAt({ ...bw, direction: 'from-top-right' }, 1, 0)).toBe('#000000');
    expect(wallGradientColorAt({ ...bw, direction: 'from-top-right' }, 0, 1)).toBe('#ffffff');
    expect(wallGradientColorAt({ ...bw, direction: 'from-bottom-right' }, 1, 1)).toBe('#000000');
    expect(wallGradientColorAt({ ...bw, direction: 'from-bottom-right' }, 0, 0)).toBe('#ffffff');
    expect(wallGradientColorAt({ ...bw, direction: 'from-bottom-left' }, 0, 1)).toBe('#000000');
    expect(wallGradientColorAt({ ...bw, direction: 'from-bottom-left' }, 1, 0)).toBe('#ffffff');
  });

  it('两种径向：中心与角点的颜色方向相反', () => {
    expect(wallGradientColorAt({ ...bw, direction: 'from-center' }, 0.5, 0.5)).toBe('#000000');
    expect(wallGradientColorAt({ ...bw, direction: 'from-center' }, 0, 0)).toBe('#ffffff');
    expect(wallGradientColorAt({ ...bw, direction: 'to-center' }, 0.5, 0.5)).toBe('#ffffff');
    expect(wallGradientColorAt({ ...bw, direction: 'to-center' }, 0, 0)).toBe('#000000');
  });

  it('aspect 参与径向距离换算，非方形文本框不会把边缘提前当成终点', () => {
    const square = wallGradientColorAt({ ...bw, direction: 'from-center' }, 1, 0.5, 1);
    const wide = wallGradientColorAt({ ...bw, direction: 'from-center' }, 1, 0.5, 2);
    expect(square).not.toBe(wide);
    // 宽框里横向半径更长，同一相对位置离中心更远的比例更大，颜色更接近终点色
    expect(square).toBe('#b4b4b4');
    expect(wide).toBe('#e4e4e4');
  });

  it('坐标夹到 0–1，非法渐变返回 null', () => {
    expect(wallGradientColorAt({ ...bw, direction: 'to-right' }, -3, 0.5)).toBe('#000000');
    expect(wallGradientColorAt({ ...bw, direction: 'to-right' }, 4, 0.5)).toBe('#ffffff');
    expect(wallGradientColorAt({ from: '#000000', to: 'red', direction: 'to-right' }, 0.5, 0.5)).toBeNull();
    expect(wallGradientColorAt({ ...bw, direction: 'sideways' as never }, 0.5, 0.5)).toBeNull();
    expect(wallGradientColorAt(undefined, 0.5, 0.5)).toBeNull();
  });
});
