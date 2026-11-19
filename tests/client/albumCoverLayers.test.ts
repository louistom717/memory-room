import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

function layer(selector: string): number {
  const rule = css.match(new RegExp(selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}', 's'))?.[1] ?? '';
  const match = rule.match(/z-index:\s*(\d+)/);
  return match ? Number(match[1]) : Number.NaN;
}

describe('封面预设层次：照片不会盖住渐变与装饰', () => {
  it('照片在最底层，渐变与其上的装饰始终可见', () => {
    expect(layer('.album-cover-art .cover-subject')).toBe(0);
    expect(layer('.album-cover-art .cover-wash')).toBe(1);
    expect(layer('.cover-travel::after')).toBe(2);
    expect(layer('.cover-lifestyle::before')).toBe(2);
    expect(layer('.album-cover-art .cover-text')).toBe(3);
  });

  it('照片按原比例完整放入，不裁切照片本身', () => {
    expect(css).toMatch(/\.album-cover-art \.cover-subject\s*\{[^}]*object-fit:\s*contain/s);
    expect(css).not.toMatch(/\.album-cover-art \.cover-subject\s*\{[^}]*object-fit:\s*cover/s);
  });
});
