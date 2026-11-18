import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const editor = readFileSync(new URL('../../src/client/pages/AlbumEditor.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');

/** 截取编辑器中两个锚点之间的片段，用来断言某块界面的实现方式。 */
export function sliceBetween(source: string, start: string, end: string): string {
  const from = source.indexOf(start);
  expect(from, `找不到起点 ${start}`).toBeGreaterThanOrEqual(0);
  const to = source.indexOf(end, from + start.length);
  expect(to, `找不到终点 ${end}`).toBeGreaterThan(from);
  return source.slice(from, to);
}

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  return match?.[1] ?? '';
}

describe('影集排版：往本页加照片用预览图', () => {
  it('照片列表渲染缩略图，不再用文件名下拉框', () => {
    const block = sliceBetween(editor, '<span>往本页加照片</span>', '＋ 文字');
    expect(block).toContain('layout-photo-picker');
    expect(block).toContain('<img');
    expect(block).toContain("thumbUrl(photo, '240')");
    expect(block).not.toContain('<select');
    expect(block).not.toContain('<option');
  });

  it('每张预览图都能直接加入本页', () => {
    const block = sliceBetween(editor, '<span>往本页加照片</span>', '＋ 文字');
    expect(block).toContain('onClick={() => addPhotoToPage(photo.id)}');
  });

  it('预览格铺满方框，避免缩略图被拉伸变形', () => {
    const body = rule('.layout-photo-option img');
    expect(body).toMatch(/width:\s*100%/);
    expect(body).toMatch(/height:\s*100%/);
    expect(body).toMatch(/object-fit:\s*cover/);
  });
});
