import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

function block(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`));
  expect(match, `缺少样式 ${selector}`).not.toBeNull();
  return match?.[1] ?? '';
}

function alphaOf(color: string): number {
  const match = color.match(/rgba\([^)]*?,\s*(0?\.\d+|1)\)/);
  return match ? Number(match[1]) : -1;
}

describe('翻页背面：镜像目标页与透墨灰度', () => {
  it('背面渲染的是目标摊面的对应页，与左页数据互不共用', () => {
    expect(reader).toContain(
      "const turnBack = turn?.dir === 'next' ? turnTarget?.left : turnTarget?.right;",
    );
    expect(reader).toContain('renderSheet(turnBack ?? null)');
    expect(reader).toContain('<div className="reader-turn-face back">');
    // 底层左页只取锁定摊面，不与背面共用同一份内容
    expect(reader).toContain('{base.left && renderSheet(base.left)}');
  });

  it('背面通过 180° 翻转镜像显示，朝向与正面相反', () => {
    expect(block('.reader-turn-face')).toMatch(/backface-visibility:\s*hidden/);
    expect(block('.reader-turn-face.back')).toMatch(/rotateY\(180deg\)/);
  });

  it('背面叠 10%–15% 的透墨灰度，并且独立合成', () => {
    const ghost = block('.reader-turn-face.back::after');
    expect(ghost).toMatch(/mix-blend-mode:\s*multiply/);
    const alpha = alphaOf(ghost.match(/background:[^;]*;/)?.[0] ?? '');
    expect(alpha).toBeGreaterThanOrEqual(0.1);
    expect(alpha).toBeLessThanOrEqual(0.15);
    expect(block('.reader-turn-face')).toMatch(/isolation:\s*isolate/);
  });
});
