import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');
const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');

/** 只取阅读器样式段，避免把书架的装饰纹理算进来。 */
const readerCss = css.slice(css.indexOf('/* ---------- 阅读器 ---------- */'));

function block(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`));
  expect(match, `缺少样式 ${selector}`).not.toBeNull();
  return match?.[1] ?? '';
}

describe('影集翻页：纯白哑光纸与轻书脊', () => {
  it('纸张干净平整：没有任何纸纹、纤维、颗粒或做旧', () => {
    expect(readerCss).not.toContain('repeating-linear-gradient');
    expect(readerCss).not.toContain('.reader-page::before');
    expect(readerCss).not.toContain('.reader-page::after');
    expect(readerCss).not.toMatch(/grain|noise|fiber|wear/i);
    expect(block('.reader-page')).toMatch(/background:\s*#ffffff/);
    expect(block('.reader-page-blank')).toMatch(/background:\s*#ffffff/);
    // 内页底色统一为纯白，不再按风格预设刷米黄
    expect(reader).toContain("background: page.kind === 'cover' ? presetStyle.background : '#ffffff'");
  });

  it('书脊只保留极轻微的装订弧度与层叠厚度', () => {
    const spine = block('.reader-spine');
    expect(spine).toContain('linear-gradient');
    expect(spine).toMatch(/rgba\(48, 46, 42, 0\.12\)/);
    expect(spine).not.toMatch(/rgba\(48, 36, 22, 0\.32\)/);
    expect(block('.reader-spine')).toMatch(/width:\s*34px/);
    expect(reader).toContain('className="reader-spine"');
  });

  it('页下投柔和浅阴影，并随翻页角度实时更新', () => {
    const spread = block('.reader-spread');
    expect(spread).toMatch(/var\(--turn-lift, 0\)/);
    expect(spread).toContain('box-shadow');
    expect(reader).toContain("'--turn-lift': String(turn ? pageCurl(turn.progress) : 0)");
    // 阴影不再使用深黑重影
    expect(spread).not.toContain('rgba(0, 0, 0, 0.62)');
  });

  it('阅读器仍然保留 3D 翻页结构，没有退化成平面淡入', () => {
    expect(css).toContain('@keyframes page-flip-next');
    expect(block('.reader-book')).toMatch(/perspective:\s*2600px/);
    expect(reader).toContain('reader-turn');
  });
});
