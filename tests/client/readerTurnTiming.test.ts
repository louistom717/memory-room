import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');

function slice(from: string, to: string): string {
  const start = reader.indexOf(from);
  expect(start, `缺少 ${from}`).toBeGreaterThan(-1);
  const end = reader.indexOf(to, start);
  expect(end, `缺少 ${to}`).toBeGreaterThan(start);
  return reader.slice(start, end);
}

describe('内容切换时机：翻页中锁定，落地后同步切换', () => {
  it('按下开始拖动时只建立翻页状态，不提前切换摊面', () => {
    const down = slice('const onPointerDown', 'const onPointerMove');
    expect(down).toContain('setTurn({ from: spread, dir');
    expect(down).not.toContain('setSpread(');
  });

  it('单击 / 滚轮 / 方向键的翻页在动画结束才切换摊面', () => {
    const animate = slice('const animateTurn = useCallback', 'const go = useCallback');
    expect(animate).not.toContain('setSpread(target);\n      playPaperTurn');
    expect(animate).toMatch(
      /setTimeout\(\(\) => \{\s*\/\/ 落地稳定后才切换摊面[\s\S]*?setSpread\(target\);\s*setTurn\(null\);/,
    );
  });

  it('拖拽过阈值后也在落地回调里切换，和翻起书页同一帧', () => {
    const settle = slice('const settleDrag', 'const onPointerUp');
    expect(settle).toMatch(
      /setTimeout\(\(\) => \{\s*if \(complete\) setSpread\(drag\.dir === 'next' \? drag\.from \+ 1 : drag\.from - 1\);\s*setTurn\(null\);/,
    );
  });

  it('过渡结束事件作为兜底，也同时切换摊面并卸载纸页', () => {
    expect(reader).toMatch(
      /onTransitionEnd=\{\s*index === 0\s*\?\s*\(event\) => \{[\s\S]*?if \(event\.propertyName !== 'transform'\) return;[\s\S]*?setSpread\(turn\.dir === 'next' \? turn\.from \+ 1 : turn\.from - 1\);\s*setTurn\(null\);/,
    );
  });

  it('底层左右两页都来自翻页期间的锁定数据', () => {
    expect(reader).toContain('const base = turn ? spreadDuringTurn(pages, turn.from, turn.dir) : current;');
    expect(reader).toContain('{base.left && renderSheet(base.left)}');
    expect(reader).toContain('{renderSheet(base.right)}');
    expect(reader).not.toContain('{renderSheet(current.right)}');
  });
});
