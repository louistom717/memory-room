import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TURN_DURATION, TURN_EASING, pageCurl } from '../../src/shared/readerGesture.ts';

const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  expect(match, `缺少样式 ${selector}`).not.toBeNull();
  return match?.[1] ?? '';
}

function keyframes(name: string): string {
  const match = css.match(new RegExp(`@keyframes\\s+${name}\\s*\\{([\\s\\S]*?)\\n\\}`));
  expect(match, `缺少关键帧 ${name}`).not.toBeNull();
  return match?.[1] ?? '';
}

describe('单击翻页：800ms 前快后慢', () => {
  it('动画固定 800ms，缓动终点略过 1 形成极轻回弹', () => {
    expect(TURN_DURATION).toBe(800);
    expect(TURN_EASING).toMatch(/^cubic-bezier\(/);
    expect(TURN_EASING).toContain('1.02');
    expect(reader).toContain('const duration = TURN_DURATION;');
    expect(reader).toContain('transform ${turn.settle}ms ${TURN_EASING}');
    expect(rule('.reader-turn.next')).toMatch(/animation:\s*page-flip-next\s+800ms/);
  });

  it('左页单击向前翻、右页单击向后翻', () => {
    expect(reader).toContain('className="reader-half left" onClick={() => go(spread - 1)}');
    expect(reader).toContain('className="reader-half right" onClick={() => go(spread + 1)}');
    expect(reader).toContain('onClick={() => go(spread - 1)}');
    expect(reader).toContain('onClick={() => go(spread + 1)}');
  });

  it('照片按钮阻止冒泡，点开照片不会顺带翻页', () => {
    expect(reader).toContain('event.stopPropagation();');
    expect(reader).toContain('onOpenPhoto(block.photoId);');
  });
});

describe('翻页卷曲：从自由边向书脊，中段最大', () => {
  it('卷曲函数在中段取最大值，起落两端归零', () => {
    expect(pageCurl(0)).toBe(0);
    expect(pageCurl(0.5)).toBe(1);
    expect(pageCurl(1)).toBeCloseTo(0, 6);
    expect(pageCurl(-1)).toBe(0);
    expect(pageCurl(2)).toBeCloseTo(0, 6);
    expect(pageCurl(Number.NaN)).toBe(0);
    expect(reader).toContain("'--turn-curl': String(pageCurl(turn.progress))");
  });

  it('卷曲方向朝书脊，翻页中段弧度最大', () => {
    expect(rule('.reader-turn.next .reader-turn-face.front')).toMatch(
      /rotateY\(calc\(var\(--turn-curl, 0\) \* -8deg\)\)/,
    );
    expect(rule('.reader-turn.prev .reader-turn-face.front')).toMatch(
      /rotateY\(calc\(var\(--turn-curl, 0\) \* 8deg\)\)/,
    );
    const curl = keyframes('page-curl-face-next');
    expect(curl).toMatch(/46%\s*\{\s*transform:\s*rotateY\(-9deg\)/);
    expect(curl).toMatch(/100%\s*\{\s*transform:\s*rotateY\(0deg\)/);
  });

  it('跟手时卷曲高光由进度驱动，不会突然闪现', () => {
    expect(css).toContain('.reader-turn.driven,');
    expect(rule('.reader-turn.driven.next::before')).toMatch(/var\(--turn-curl, 0\)/);
    expect(css).toContain('page-curl-glow');
  });
});

describe('翻页背面：对应内容与透墨', () => {
  it('背面同步渲染目标页，并叠一层透墨', () => {
    expect(reader).toContain('<div className="reader-turn-face back">{renderSheet(turnBack ?? null)}</div>');
    expect(rule('.reader-turn-face.back')).toMatch(/rotateY\(180deg\)/);
    expect(rule('.reader-turn-face.back::after')).toMatch(/mix-blend-mode:\s*multiply/);
  });

  it('落地回弹只是极小幅度的折返', () => {
    const curl = keyframes('page-curl-face-next');
    expect(curl).toMatch(/82%\s*\{\s*transform:\s*rotateY\(5deg\)/);
    expect(curl).not.toMatch(/rotateY\(-?[2-9]\d+deg\)/);
  });
});
