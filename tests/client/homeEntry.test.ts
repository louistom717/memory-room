import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../../src/client/styles/home.css', import.meta.url), 'utf8');

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  return match?.[1] ?? '';
}

describe('首页个人作品展入口不遮挡文字', () => {
  it('画框固定在右上角，不再用居中定位压住标题', () => {
    const gallery = rule('.entry-gallery');
    expect(gallery).toMatch(/right:\s*24px/);
    expect(gallery).toMatch(/top:\s*44px/);
    expect(gallery).not.toMatch(/left:\s*50%/);
    expect(gallery).not.toMatch(/translate\(-50%,\s*-50%\)/);
  });

  it('入口文字层级高于装饰画框', () => {
    const text = rule('.entry-top,\n.entry h2,\n.entry-desc');
    expect(text).toMatch(/position:\s*relative/);
    expect(text).toMatch(/z-index:\s*2/);
  });
});

describe('首页入口：日历与足迹放大到与上一行等宽', () => {
  const span = (selector: string) => Number(rule(selector).match(/grid-column:\s*span (\d+)/)?.[1] ?? 0);

  it('两入口宽度之和等于影集与随心贴之和，两行都铺满 12 栏', () => {
    expect(rule('.home-entries')).toMatch(/grid-template-columns:\s*repeat\(12,\s*1fr\)/);
    expect(span('.entry-albums')).toBe(7);
    expect(span('.entry-wall')).toBe(5);
    expect(span('.entry-calendar')).toBe(7);
    expect(span('.entry-footprint')).toBe(5);
    expect(span('.entry-calendar') + span('.entry-footprint')).toBe(
      span('.entry-albums') + span('.entry-wall'),
    );
    expect(span('.entry-calendar') + span('.entry-footprint')).toBe(12);
  });

  it('日历与足迹的装饰图也随卡片放大', () => {
    expect(Number(rule('.entry-cal').match(/width:\s*(\d+)px/)?.[1])).toBeGreaterThan(132);
    expect(Number(rule('.entry-dots').match(/width:\s*(\d+)px/)?.[1])).toBeGreaterThan(120);
  });
});
