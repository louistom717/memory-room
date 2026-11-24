import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../../src/client/styles/albums.css', import.meta.url), 'utf8');
const cover = readFileSync(new URL('../../src/client/components/AlbumCover.tsx', import.meta.url), 'utf8');
const reader = readFileSync(new URL('../../src/client/pages/AlbumReader.tsx', import.meta.url), 'utf8');
const editor = readFileSync(new URL('../../src/client/pages/AlbumEditor.tsx', import.meta.url), 'utf8');
const pdf = readFileSync(new URL('../../src/server/media/pdf.ts', import.meta.url), 'utf8');

/** 取出某个选择器的规则块，用来断言里面没有意外的 font-weight。 */
function ruleBlock(source: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`${escaped}\\s*\\{([^}]*)\\}`, 's').exec(source);
  return match ? match[1] : '';
}

describe('排版预览与成品字重一致：唯一来源是 bold 字段', () => {
  it('封面文字框的 CSS 不再硬编码字重，避免覆盖数据字段', () => {
    expect(ruleBlock(css, '.album-cover-art .cover-text.title')).not.toContain('font-weight');
    expect(ruleBlock(css, '.album-cover-art .cover-text.body')).not.toContain('font-weight');
    // 版式原有的字距保留，字重修复不应顺手改掉排版设计
    expect(ruleBlock(css, '.album-cover-art .cover-text.title')).toContain('letter-spacing');
  });

  it('封面、阅读器、排版画布三处都按 bold 显式输出 700 / 400', () => {
    expect(cover).toContain('fontWeight: block.bold ? 700 : 400');
    expect(reader).toContain('fontWeight: block.bold ? 700 : 400');
    expect(editor).toContain('fontWeight: element.bold ? 700 : 400');
    // 不允许再有三处省略常规字重的写法，否则会退回浏览器的默认字重
    expect(cover).not.toContain('fontWeight: block.bold ? 700 : undefined');
    expect(reader).not.toContain('fontWeight: block.bold ? 700 : undefined');
    expect(editor).not.toContain('fontWeight: element.bold ? 700 : undefined');
  });

  it('PDF 仍只以 bold 字段决定加粗，与 HTML 的 700 / 400 对应', () => {
    expect(pdf).toContain('tb.bold === true');
    expect(pdf).toContain('segment.bold ?? baseBold');
  });
});
