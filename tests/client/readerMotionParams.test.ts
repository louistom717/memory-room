import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BOUNCE_DURATION,
  BOUNCE_EASING,
  TURN_COMPLETE_RATIO,
  TURN_DURATION,
  TURN_EASING,
  TURN_VELOCITY_THRESHOLD,
  completeDuration,
} from '../../src/shared/readerGesture.ts';

const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

describe('动效参数：500ms / 30% / 250ms 回弹', () => {
  it('单击 500ms，ease-out-quad 前快后慢', () => {
    expect(TURN_DURATION).toBe(500);
    expect(TURN_EASING).toBe('cubic-bezier(0.25, 0.46, 0.45, 0.94)');
    expect(reader).toContain('const duration = TURN_DURATION;');
  });

  it('完成阈值 30%，并支持甩动速度判定', () => {
    expect(TURN_COMPLETE_RATIO).toBe(0.3);
    expect(TURN_VELOCITY_THRESHOLD).toBeGreaterThan(0);
    expect(reader).toContain('drag.dir, drag.velocity');
  });

  it('未达阈值回弹 250ms，带轻微弹性', () => {
    expect(BOUNCE_DURATION).toBe(250);
    expect(BOUNCE_EASING).toBe('cubic-bezier(0.34, 1.4, 0.64, 1)');
    expect(reader).toContain('const easing = complete ? TURN_EASING : BOUNCE_EASING;');
  });

  it('补完动画把总时长凑满 500ms', () => {
    expect(completeDuration(0)).toBe(500);
    expect(completeDuration(250)).toBe(250);
    expect(completeDuration(480)).toBe(100);
    expect(completeDuration(10_000)).toBe(100);
  });
});

describe('60fps：只动合成层属性', () => {
  it('翻页条带只过渡 transform，并提前声明 will-change', () => {
    expect(css).toMatch(/\.reader-turn-strip \{\s*will-change:\s*transform/);
    expect(reader).toContain("transition: turn.settle ? `transform ${turn.settle}ms ${turn.easing}` : 'none'");
    // 过渡里不出现会触发重排 / 重绘的属性
    expect(reader).not.toMatch(/transition: turn\.settle \? `(width|height|top|left|filter|box-shadow)/);
  });

  it('纸张阴影由 CSS 变量计算，不在每帧写内联阴影', () => {
    expect(reader).toContain("'--turn-lift': String(turn ? pageCurl(turn.progress) : 0)");
    expect(css).toMatch(/var\(--turn-lift, 0\)/);
  });
});
