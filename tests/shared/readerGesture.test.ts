import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BOUNCE_DURATION,
  BOUNCE_EASING,
  TURN_COMPLETE_RATIO,
  TURN_EDGE_RATIO,
  TURN_VELOCITY_THRESHOLD,
  completeDuration,
  dragDistanceRatio,
  dragProgress,
  dragVerticalCurl,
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

describe('翻页触发区：左右边缘各 15% 且优先于正文区', () => {
  it('按页面宽度切出左右触发区和正文区', () => {
    expect(TURN_EDGE_RATIO).toBe(0.15);
    expect(readerHitZone(0)).toBe('turn-prev');
    expect(readerHitZone(0.04)).toBe('turn-prev');
    expect(readerHitZone(0.1499)).toBe('turn-prev');
    expect(readerHitZone(0.15)).toBe('body');
    expect(readerHitZone(0.5)).toBe('body');
    expect(readerHitZone(0.85)).toBe('body');
    expect(readerHitZone(0.8501)).toBe('turn-next');
    expect(readerHitZone(1)).toBe('turn-next');
    expect(readerHitZone(Number.NaN)).toBe('body');
    expect(zoneDirection('turn-prev')).toBe('prev');
    expect(zoneDirection('turn-next')).toBe('next');
    expect(zoneDirection('body')).toBeNull();
  });

  it('边缘命中时阅读器先返回，正文区只记录拖动起点', () => {
    expect(reader).toContain('readerHitZone((event.clientX - rect.left) / rect.width)');
    expect(reader).toContain('const dir = zoneDirection(zone);');
    expect(reader).toContain('if (!dir) {');
    expect(reader).toContain('bodyPress.current = { x: event.clientX, y: event.clientY };');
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

  it('拖动超过页宽 30% 即完成，恰好 30% 也算完成', () => {
    expect(TURN_COMPLETE_RATIO).toBe(0.3);
    expect(shouldCompleteTurn(-119, 400, 'next')).toBe(false);
    expect(shouldCompleteTurn(-120, 400, 'next')).toBe(true);
    expect(shouldCompleteTurn(-200, 400, 'next')).toBe(true);
    expect(shouldCompleteTurn(120, 400, 'prev')).toBe(true);
    expect(shouldCompleteTurn(120, 400, 'next')).toBe(false);
  });

  it('拖拽末速度达到阈值也判定为完成翻页', () => {
    expect(TURN_VELOCITY_THRESHOLD).toBe(0.4);
    expect(shouldCompleteTurn(-40, 400, 'next', -0.5)).toBe(true);
    expect(shouldCompleteTurn(40, 400, 'prev', 0.5)).toBe(true);
    expect(shouldCompleteTurn(-40, 400, 'next', 0.9)).toBe(false);
    expect(shouldCompleteTurn(40, 400, 'prev', -0.9)).toBe(false);
    expect(shouldCompleteTurn(-40, 400, 'next', Number.NaN)).toBe(false);
  });

  it('画面进度带阻尼，甩得越快越接近翻到位', () => {
    const raw = dragDistanceRatio(-200, 400, 'next');
    const damped = dragProgress(-200, 400, 'next');
    expect(damped).toBeGreaterThan(0);
    expect(damped).toBeLessThan(raw);
    expect(dragProgress(-400, 400, 'next')).toBe(1);
    expect(dragProgress(400, 400, 'next')).toBe(0);
    expect(dragProgress(-120, 400, 'next', -2)).toBeGreaterThan(dragProgress(-120, 400, 'next'));
    expect(dragProgress(-120, 400, 'next', 2)).toBe(dragProgress(-120, 400, 'next'));
  });

  it('未过阈值回弹 250ms，过阈值后与拖动时间凑满 500ms', () => {
    expect(settleDuration(0)).toBe(250);
    expect(settleDuration(2)).toBe(250);
    expect(completeDuration(0)).toBe(500);
    expect(completeDuration(200)).toBe(300);
    expect(completeDuration(2000)).toBe(100);
    expect(Number.isNaN(completeDuration(Number.NaN))).toBe(false);
  });

  it('纵向拖动带来轻微卷曲，范围不失控', () => {
    expect(dragVerticalCurl(40, 400)).toBeCloseTo(0.1);
    expect(dragVerticalCurl(-400, 400)).toBe(-1);
    expect(dragVerticalCurl(900, 400)).toBe(1);
    expect(dragVerticalCurl(40, 0)).toBe(0);
    expect(dragVerticalCurl(Number.NaN, 400)).toBe(0);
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
    expect(reader).toContain(
      'shouldCompleteTurn(event.clientX - drag.startX, drag.width, drag.dir, drag.velocity)',
    );
    expect(reader).toContain('!drag.moved || shouldCompleteTurn(');
    expect(reader).toContain("if (complete) setSpread(drag.dir === 'next' ? drag.from + 1 : drag.from - 1);");
    expect(reader).toContain("book.addEventListener('wheel', onWheel, { passive: false })");
    expect(reader).toContain('suppressClick.current');
    expect(reader).toContain('completeDuration(elapsed)');
    expect(reader).toContain('settleDuration()');
    expect(reader).toContain('BOUNCE_EASING');
  });

  it('拖动区按单页宽度计算，正文区拖动不翻页', () => {
    expect(reader).toContain('width: rect.width / 2,');
    expect(reader).toContain('readerHitZone((event.clientX - rect.left) / rect.width)');
    expect(reader).toContain('bodyPress.current = { x: event.clientX, y: event.clientY };');
    expect(reader).toContain('Math.hypot(event.clientX - press.x, event.clientY - press.y) > 3');
    expect(reader).toContain('dragVerticalCurl(event.clientY - drag.startY, drag.height)');
    expect(reader).toContain('originCurl: ((event.clientY - rect.top) / rect.height - 0.5) * 0.8');
    expect(reader).toContain('dragProgress(event.clientX - drag.startX, drag.width, drag.dir, drag.velocity)');
    expect(reader).toContain('curlStripAngles(turn.progress, turn.dir, TURN_STRIP_COUNT)');
    expect(BOUNCE_DURATION).toBe(250);
    expect(BOUNCE_EASING).toContain('1.4');
  });

  it('跟手的书页由拖拽进度切成柔曲面条带，不再叠加整页关键帧', () => {
    expect(reader).toContain('rotateY(${angle}deg) rotateX(${curlTiltY(turnTilt, t)}deg)');
    expect(reader).toContain("'--turn-progress': String(turn.progress)");
    expect(css).toContain('.reader-turn.next .reader-turn-strip');
    expect(css).toContain('.reader-turn.prev .reader-turn-strip');
    expect(css).not.toContain('@keyframes page-flip-next');
    expect(css).not.toContain('@keyframes page-curl-face-next');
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
