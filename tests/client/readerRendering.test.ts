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

describe('画面质量：照片与文字完整、纸色统一', () => {
  it('照片完整显示原比例，不裁切不拉伸', () => {
    const image = block('.reader-photo img');
    expect(image).toMatch(/width:\s*100%/);
    expect(image).toMatch(/height:\s*100%/);
    expect(image).toMatch(/object-fit:\s*contain/);
    expect(image).toMatch(/object-position:\s*center/);
    expect(image).not.toMatch(/object-fit:\s*cover/);
    expect(image).not.toMatch(/transform:\s*scale/);
  });

  it('文字只随页面宽度缩放，不做非等比形变', () => {
    const text = block('.reader-text');
    expect(text).toMatch(/white-space:\s*pre-wrap/);
    expect(text).not.toMatch(/transform:/);
    expect(reader).toContain('fontSize: block.fontSize ? `${block.fontSize}cqw` : undefined');
  });

  it('照片块位置按页面百分比落位，和条带切片使用同一坐标系', () => {
    expect(reader).toContain('left: `${block.x * 100}%`');
    expect(reader).toContain('top: `${block.y * 100}%`');
    expect(reader).toContain('width: `${block.w * 100}%`');
    expect(reader).toContain('height: `${block.h * 100}%`');
    // 条带里复制整页并按切片偏移，保证照片和文字跨条带不错位
    expect(reader).toContain('style={{ left: `${contentLeft}%`, width: `${TURN_STRIP_COUNT * 100}%` }}');
  });

  it('内页纸张底色统一纯白，封面才使用装帧底色', () => {
    expect(block('.reader-page')).toMatch(/background:\s*#ffffff/);
    expect(block('.reader-page-blank')).toMatch(/background:\s*#ffffff/);
    expect(reader).toContain("background: page.kind === 'cover' ? presetStyle.background : '#ffffff'");
  });
});
