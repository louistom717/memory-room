import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  TURN_COMPLETE_RATIO,
  TURN_EDGE_RATIO,
  dragDistanceRatio,
  dragProgress,
  paperFrictionParams,
  readerHitZone,
  settleDuration,
  shouldCompleteTurn,
  turnAngle,
  zoneDirection,
} from '../../src/shared/readerGesture.ts';

const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');
const sound = readFileSync(new URL('../../src/client/lib/paperSound.ts', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

describe('翻页触发区：左右边缘各 10% 且优先于正文区', () => {
  it('按页面宽度切出左右触发区和正文区', () => {
    expect(TURN_EDGE_RATIO).toBe(0.1);
    expect(readerHitZone(0)).toBe('turn-prev');
    expect(readerHitZone(0.04)).toBe('turn-prev');
    expect(readerHitZone(0.0999)).toBe('turn-prev');
    expect(readerHitZone(0.1)).toBe('body');
    expect(readerHitZone(0.5)).toBe('body');
    expect(readerHitZone(0.9)).toBe('body');
    expect(readerHitZone(0.9001)).toBe('turn-next');
    expect(readerHitZone(1)).toBe('turn-next');
    expect(readerHitZone(Number.NaN)).toBe('body');
    expect(zoneDirection('turn-prev')).toBe('prev');
    expect(zoneDirection('turn-next')).toBe('next');
    expect(zoneDirection('body')).toBeNull();
  });

  it('边缘命中时阅读器先返回，正文区不会抢走翻页', () => {
    expect(reader).toContain('readerHitZone((event.clientX - rect.left) / rect.width)');
    expect(reader).toContain('const dir = zoneDirection(zone);');
    expect(reader).toContain('if (!dir) return;');
    // 正文区划词面板本轮不做，也不留下入口
    expect(reader).not.toContain('翻译');
    expect(reader).not.toContain('translate-panel');
    expect(reader).not.toContain('word-panel');
  });
});

describe('拖动翻页：阻尼、阈值与回弹', () => {
  it('只统计朝翻页方向的拖动距离', () => {
    expect(dragDistanceRatio(-120, 400, 'next')).toBeCloseTo(0.3);
    expect(dragDistanceRatio(120, 400, 'prev')).toBeCloseTo(0.3);
    expect(dragDistanceRatio(120, 400, 'next')).toBe(0);
    expect(dragDistanceRatio(-120, 400, 'prev')).toBe(0);
    expect(dragDistanceRatio(-120, 0, 'next')).toBe(0);
  });

  it('拖动超过页宽 30% 才完成，恰好 30% 也算完成', () => {
    expect(TURN_COMPLETE_RATIO).toBe(0.3);
    expect(shouldCompleteTurn(-119, 400, 'next')).toBe(false);
    expect(shouldCompleteTurn(-120, 400, 'next')).toBe(true);
    expect(shouldCompleteTurn(-200, 400, 'next')).toBe(true);
    expect(shouldCompleteTurn(120, 400, 'prev')).toBe(true);
    expect(shouldCompleteTurn(120, 400, 'next')).toBe(false);
  });

  it('画面进度带阻尼，落后于鼠标但不反向', () => {
    const raw = dragDistanceRatio(-200, 400, 'next');
    const damped = dragProgress(-200, 400, 'next');
    expect(damped).toBeGreaterThan(0);
    expect(damped).toBeLessThan(raw);
    expect(dragProgress(-400, 400, 'next')).toBe(1);
    expect(dragProgress(400, 400, 'next')).toBe(0);
  });

  it('释放后的动画不超过 200ms，甩得越快收得越快', () => {
    const slow = settleDuration(0);
    const fast = settleDuration(2);
    expect(slow).toBeLessThanOrEqual(200);
    expect(fast).toBeLessThanOrEqual(200);
    expect(fast).toBeLessThan(slow);
    expect(fast).toBeGreaterThanOrEqual(150);
  });

  it('翻页角度从 0 到 180°，左右方向相反', () => {
    expect(turnAngle(0, 'next')).toBe(0);
    expect(turnAngle(1, 'next')).toBe(-180);
    expect(turnAngle(1, 'prev')).toBe(180);
    expect(turnAngle(2, 'next')).toBe(-180);
    expect(turnAngle(-1, 'next')).toBe(0);
  });
});

describe('翻页手势接到阅读器与纸张音', () => {
  it('阅读器有拖动、回弹、滚轮和点击抑制', () => {
    expect(reader).toContain('onPointerDown={onPointerDown}');
    expect(reader).toContain('setPointerCapture');
    expect(reader).toContain('shouldCompleteTurn(event.clientX - drag.startX, drag.width, drag.dir)');
    expect(reader).toContain('if (!complete) setSpread(drag.from);');
    expect(reader).toContain("book.addEventListener('wheel', onWheel, { passive: false })");
    expect(reader).toContain('suppressClick.current');
    expect(reader).toContain('settleDuration(drag.velocity)');
  });

  it('跟手的书页由拖拽进度控制，CSS 不再叠加关键帧', () => {
    expect(reader).toContain('rotateY(${turnAngle(turn.progress, turn.dir)}deg)');
    expect(reader).toContain("'--turn-progress': String(turn.progress)");
    expect(css).toContain('.reader-turn.driven,');
    expect(css).toContain('animation: none;');
    expect(css).toContain('calc(var(--turn-progress, 0) * 0.85)');
  });

  it('纸张摩擦声用 WebAudio 合成，不依赖外部音频文件', () => {
    expect(sound).toContain('createBuffer');
    expect(sound).toContain("filter.type = 'bandpass'");
    expect(sound).not.toMatch(/\.mp3|\.wav|new Audio\(/);
    expect(reader).toContain('playPaperTurn(1)');
    const params = paperFrictionParams(1);
    expect(params.duration).toBeGreaterThan(0);
    expect(params.gain).toBeGreaterThan(0);
    expect(params.filterHz).toBeGreaterThan(paperFrictionParams(0).filterHz);
  });
});
