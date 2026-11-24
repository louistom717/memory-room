import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const page = readFileSync(
  new URL('../../src/client/pages/WallPage.tsx', import.meta.url),
  'utf8',
);
const css = readFileSync(new URL('../../src/client/styles/wall.css', import.meta.url), 'utf8');

describe('随心贴：独立文本框界面', () => {
  it('入口、创建与渲染都已接上', () => {
    expect(page).toContain('const addText = () =>');
    expect(page).toContain('<button onClick={addText}>写一段文字</button>');
    expect(page).toContain('className={`wall-text ${');
    expect(page).toContain('className="wall-text-body"');
    expect(page).toContain('className="wall-text-resize"');
    expect(page).toContain("selected.type === 'text'");
  });

  it('拖动与右下角缩放复用墙面手势', () => {
    expect(page).toContain("item.type === 'text'");
    expect(page).toContain('WALL_TEXT_BASE * item.scale');
    expect(page).toContain("entry.type === 'text' && item.type === 'text'");
    expect(page).toContain(".wall-shape, .wall-text')) return;");
  });

  it('文字按框宽换行，超出部分不撑破墙面', () => {
    expect(css).toContain('.wall-text-body');
    expect(css).toMatch(/\.wall-text-body \{[^}]*white-space: pre-wrap;/s);
    expect(css).toMatch(/\.wall-text-body \{[^}]*overflow-wrap: anywhere;/s);
    expect(css).toMatch(/\.wall-text-body \{[^}]*overflow: hidden;/s);
  });

  it('字号滑块放宽上限并保留数字输入框，可以继续手填放大', () => {
    expect(page).toContain('function WallTextSizeField');
    expect(page).toContain('WALL_TEXT_FONT_SIZE_SLIDER_MAX');
    expect(page).toMatch(/max=\{sliderMax\}/);
    expect(page).toContain('aria-label="文字字号"');
    expect(page).toMatch(/normalizeWallTextFontSize\(event\.target\.value\)/);
    // 旧的硬上限已经取消，字号不再被夹到 72
    expect(page).not.toContain('WALL_TEXT_MAX_FONT_SIZE');
    expect(page).not.toContain('clampWallTextFontSize');
  });
});
