import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const picker = readFileSync(new URL('../../src/client/components/ColorPicker.tsx', import.meta.url), 'utf8');
const editor = readFileSync(new URL('../../src/client/pages/AlbumEditor.tsx', import.meta.url), 'utf8');
const wall = readFileSync(new URL('../../src/client/pages/WallPage.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/base.css', import.meta.url), 'utf8');

describe('全局选色盘', () => {
  it('包含色相滑杆、饱和度/明度区域与十六进制输入', () => {
    expect(picker).toContain('className="color-picker-hue"');
    expect(picker).toContain('className="color-picker-field"');
    expect(picker).toContain('className="color-picker-saturation"');
    expect(picker).toContain('className="color-picker-value"');
    expect(picker).toContain('aria-label="十六进制颜色"');
  });

  it('已选颜色有回显，并能连续拖动取色', () => {
    expect(picker).toContain('style={{ background: hsvToHex(hsv.h, hsv.s, hsv.v) }}');
    expect(picker).toContain('onPointerMove');
    expect(picker).toContain('setPointerCapture');
    expect(picker).toContain('hexToHsv');
  });

  it('按下时阻止选中页面文字，指针被系统抢走后能正确结束拖动', () => {
    expect(picker).toContain('event.preventDefault()');
    expect(picker).toContain('onLostPointerCapture');
  });

  it('封面/内页文字颜色与随心贴纸色都用同一个选色盘', () => {
    expect(editor).toContain('<ColorPicker');
    expect(editor).toContain("label=\"文字颜色\"");
    expect(wall).toContain('<ColorPicker');
    expect(wall).toContain("label=\"自定义纸色\"");
    expect(wall).toContain('paperColor');
  });

  it('选色盘有可见的色相条与拖拽指针', () => {
    expect(css).toMatch(/\.color-picker-hue\s*\{/);
    expect(css).toMatch(/linear-gradient\(90deg, #f00, #ff0/);
    expect(css).toMatch(/\.color-picker-cursor\s*\{/);
  });
});
