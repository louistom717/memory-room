import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CLICK_TURN_RATIO,
  TURN_EDGE_RATIO,
  readerClickZone,
  readerHitZone,
} from '../../src/shared/readerGesture.ts';

const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');

describe('单击触发区：页面左右各 1/4', () => {
  it('左侧 1/4 向前、右侧 1/4 向后，中间正文区不翻页', () => {
    expect(CLICK_TURN_RATIO).toBe(0.25);
    expect(readerClickZone(0)).toBe('prev');
    expect(readerClickZone(0.2499)).toBe('prev');
    expect(readerClickZone(0.25)).toBeNull();
    expect(readerClickZone(0.5)).toBeNull();
    expect(readerClickZone(0.75)).toBeNull();
    expect(readerClickZone(0.7501)).toBe('next');
    expect(readerClickZone(1)).toBe('next');
    expect(readerClickZone(Number.NaN)).toBeNull();
  });

  it('单击统一走单击翻页动画，不会走另一套位置', () => {
    expect(reader).toContain('const onBookClick');
    expect(reader).toContain('onClick={onBookClick}');
    expect(reader).toMatch(/const dir = readerClickZone\(\(event\.clientX - rect\.left\) \/ rect\.width\);/);
    expect(reader).toContain('if (!dir) return;');
    expect(reader).toContain('animateTurn(dir);');
  });
});

describe('拖拽触发区：左右边缘 15% 或角落', () => {
  it('起点必须在边缘 15% 内，正文区拖动不翻页', () => {
    expect(TURN_EDGE_RATIO).toBe(0.15);
    expect(readerHitZone(0.05)).toBe('turn-prev');
    expect(readerHitZone(0.2)).toBe('body');
    expect(readerHitZone(0.8)).toBe('body');
    expect(readerHitZone(0.95)).toBe('turn-next');
    expect(reader).toContain('readerHitZone((event.clientX - rect.left) / rect.width)');
    expect(reader).toContain('bodyPress.current = { x: event.clientX, y: event.clientY };');
  });

  it('正文区拖动不会误触发翻页，也不新增文字选中或翻译面板', () => {
    expect(reader).not.toMatch(/selectionchange|window\.getSelection|translate/i);
    expect(reader).toContain('suppressClick.current = true');
  });
});

describe('滚轮与方向键：和单击同一套动画', () => {
  it('滚轮与方向键都调用同一个 animateTurn', () => {
    expect(reader).toContain("animateTurn(event.deltaY > 0 ? 'next' : 'prev')");
    expect(reader).toContain("if (event.key === 'ArrowRight') go(spread + 1);");
    expect(reader).toContain("if (event.key === 'ArrowLeft') go(spread - 1);");
    expect(reader).toMatch(/const go = useCallback\([\s\S]*?animateTurn\(next > spread \? 'next' : 'prev'\);/);
  });
});
