import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { spreadAt } from '../../src/shared/albumSpread.ts';
import type { AlbumPage } from '../../src/shared/albumLayout.ts';

const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

function block(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`));
  expect(match, `缺少样式 ${selector}`).not.toBeNull();
  return match?.[1] ?? '';
}

function page(pageNumber: number, kind: AlbumPage['kind'] = 'photos'): AlbumPage {
  return { kind, pageNumber, blocks: [], captionY: 0.88 };
}

describe('封面态：只渲染右侧单页', () => {
  it('封面摊左页为空，不会生成空白占位页或内衬纸', () => {
    expect(spreadAt([page(1, 'cover'), page(2)], 0)).toEqual({ left: null, right: page(1, 'cover') });
    expect(reader).not.toContain('reader-endpaper');
    expect(css).not.toContain('.reader-endpaper');
    expect(reader).toContain('{base.left && renderSheet(base.left)}');
  });

  it('封面态隐藏左半与书脊，翻开后恢复左右双页', () => {
    // 以当前摊面是否真的有左页为准：翻回封面时从起翻帧起就收起左半
    expect(reader).toContain("base.left === null ? 'is-cover'");
    expect(block('.reader-spread.is-cover')).toMatch(/background:\s*transparent/);
    expect(block('.reader-spread.is-cover')).toMatch(/box-shadow:\s*none/);
    expect(block('.reader-spread.is-cover .reader-half.left')).toMatch(/visibility:\s*hidden/);
    expect(block('.reader-spread.is-cover .reader-spine')).toMatch(/opacity:\s*0/);
    // 阴影只落在右侧封面页上，不会在空白左半投出第二本书的影子
    expect(block('.reader-spread.is-cover .reader-half.right')).toContain('box-shadow');
    // 内页摊平仍然是左右各一半
    expect(block('.reader-half')).toMatch(/width:\s*50%/);
  });

  it('返回封面时左页随落地一起收起，不额外做淡出动画', () => {
    // 左页是否渲染只取决于当前摊面的 left，不用透明度过渡制造跳变
    expect(reader).toContain('{base.left && renderSheet(base.left)}');
    expect(block('.reader-spread.is-cover .reader-half.left')).not.toContain('transition');
  });
});
