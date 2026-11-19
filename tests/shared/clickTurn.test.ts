import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  TURN_DURATION,
  TURN_EASING,
  curlStripAngles,
  curlTiltY,
  pageCurl,
} from '../../src/shared/readerGesture.ts';

const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`));
  expect(match, `缺少样式 ${selector}`).not.toBeNull();
  return match?.[1] ?? '';
}

describe('单击翻页：800ms 前快后慢', () => {
  it('动画固定 800ms，缓动终点略过 1 形成极轻回弹', () => {
    expect(TURN_DURATION).toBe(800);
    expect(TURN_EASING).toMatch(/^cubic-bezier\(/);
    expect(TURN_EASING).toContain('1.02');
    expect(reader).toContain('const duration = TURN_DURATION;');
    expect(reader).toContain('transform ${turn.settle}ms ${turn.easing}');
  });

  it('左 1/4 单击向前翻、右 1/4 单击向后翻，中间不翻页', () => {
    expect(reader).toContain('onClick={onBookClick}');
    expect(reader).toContain('readerClickZone((event.clientX - rect.left) / rect.width)');
    expect(reader).toContain("const target = dir === 'next' ? spread + 1 : spread - 1;");
    expect(reader).not.toContain('className="reader-half left" onClick');
    expect(reader).not.toContain('className="reader-half right" onClick');
  });

  it('照片按钮阻止冒泡，点开照片不会顺带翻页', () => {
    expect(reader).toContain('event.stopPropagation();');
    expect(reader).toContain('onOpenPhoto(block.photoId);');
  });
});

describe('翻页卷曲：从角落向书脊渐变', () => {
  it('卷曲函数在中段取最大值，起落两端归零', () => {
    expect(pageCurl(0)).toBe(0);
    expect(pageCurl(0.5)).toBe(1);
    expect(pageCurl(1)).toBeCloseTo(0, 6);
    expect(pageCurl(-1)).toBe(0);
    expect(pageCurl(2)).toBeCloseTo(0, 6);
    expect(pageCurl(Number.NaN)).toBe(0);
    expect(reader).toContain('turnAngles = turn ? curlStripAngles(turn.progress, turn.dir, TURN_STRIP_COUNT)');
  });

  it('条带角度总和等于整页翻角，中段自由边比书脊弯曲更多', () => {
    const next = curlStripAngles(0.5, 'next', 6);
    expect(next).toHaveLength(6);
    expect(next.reduce((sum, angle) => sum + angle, 0)).toBeCloseTo(-90, 0);
    // next 为负角度：靠自由边的最后一条比靠书脊的第一条转得更多
    expect(next[5] ?? 0).toBeLessThan(next[0] ?? 0);
    expect(Math.abs(next[5] ?? 0)).toBeGreaterThan(15);

    const prev = curlStripAngles(0.5, 'prev', 6);
    expect(prev.reduce((sum, angle) => sum + angle, 0)).toBeCloseTo(90, 0);
    expect(prev[5] ?? 0).toBeGreaterThan(prev[0] ?? 0);
  });

  it('起落两端条带完全平直，不会出现生硬折痕', () => {
    for (const p of [0, 1]) {
      const angles = curlStripAngles(p, 'next', 6);
      const spread = Math.max(...angles) - Math.min(...angles);
      expect(spread).toBeLessThan(0.02);
    }
  });

  it('纵向卷曲靠近自由边更明显，拖拽角落时带阻尼倾斜', () => {
    expect(curlTiltY(0.6, 0.9)).toBeGreaterThan(curlTiltY(0.6, 0.1));
    expect(curlTiltY(0, 0.5)).toBe(0);
    expect(reader).toContain('curlTiltY(turnTilt, t)');
    expect(reader).toContain('curlY: 0.35');
  });
});

describe('翻页背面：对应内容与透墨', () => {
  it('背面同步渲染目标页，并叠一层透墨', () => {
    expect(reader).toContain('renderSheet(turnBack ?? null)');
    expect(rule('.reader-turn-face.back')).toMatch(/rotateY\(180deg\)/);
    expect(rule('.reader-turn-face.back::after')).toMatch(/mix-blend-mode:\s*multiply/);
  });
});
