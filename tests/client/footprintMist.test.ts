import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = readFileSync(new URL('../../src/client/pages/FootprintPage.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/footprint.css', import.meta.url), 'utf8');

describe('中国地图省界画在雾层之上', () => {
  it('雾层合成之后才重新描分省界线，省界不会被雾整片盖住', () => {
    const fogAt = source.indexOf('ctx.drawImage(fog');
    const provinceAt = source.indexOf('chinaProvinceStroke(view.scale)');
    expect(fogAt).toBeGreaterThan(-1);
    expect(provinceAt).toBeGreaterThan(fogAt);
    expect(source.slice(provinceAt, provinceAt + 360)).toMatch(/ctx\.stroke\(chinaPath\)/);
  });

  it('中国模式的雾比世界模式更透，薄雾下仍能看见陆地轮廓', () => {
    // 雾色由「未点亮」色派生，透明度仍按模式区分
    expect(source).toMatch(/fctx\.fillStyle = footprintAlpha\(unlit, mode === 'world' \? 0\.93 : [\d.]+\)/);
    const chinaFog = source.match(/mode === 'world' \? 0\.93 : ([\d.]+)\)/);
    expect(chinaFog).not.toBeNull();
    const alpha = Number(chinaFog?.[1]);
    expect(alpha).toBeGreaterThan(0.65);
    expect(alpha).toBeLessThan(0.93);
  });
});

describe('足迹地图位置', () => {
  it('世界地图用太平洋居中投影，中国地图按官方主图范围取景', () => {
    expect(source).toMatch(/createWorldProjection\(w, h\)/);
    expect(source).toMatch(/createChinaProjection\(w, h\)/);
    expect(source).not.toMatch(/geoNaturalEarth1\s*\(\)/);
  });
});

describe('点亮城市更醒目且没有扩散效果', () => {
  it('点亮标记使用用户选定的高对比色，图例颜色同步', () => {
    expect(source).toMatch(/const litColor = footprintColors\.lit/);
    expect(source).toMatch(/ctx\.fillStyle = litColor/);
    expect(source).toMatch(/className="fp-legend-dot" style=\{\{ background: footprintColors\.lit \}\}/);
    expect(source).not.toMatch(/#b8875a/);
    expect(css).toMatch(/\.fp-legend-dot\s*\{[^}]*background:\s*#2f6f63/);
  });

  it('不再绘制圆形波纹与逐帧扩散动画', () => {
    expect(source).not.toMatch(/pulseRef/);
    expect(source).not.toMatch(/波纹/);
    expect(source).not.toMatch(/easeOut/);
    expect(source).not.toMatch(/const pulse =/);
  });
});

describe('足迹配色可自定义', () => {
  it('提供未点亮/已点亮两个色块，复用同一套选色盘', () => {
    expect(source).toMatch(/className=\{`fp-swatch \$\{colorTarget === 'unlit'/);
    expect(source).toMatch(/className=\{`fp-swatch \$\{colorTarget === 'lit'/);
    expect(source).toMatch(/未点亮区域（背景）/);
    expect(source).toMatch(/<ColorPicker/);
    expect(css).toMatch(/\.fp-palette\s*\{/);
    expect(css).toMatch(/\.fp-swatch\s*\{/);
  });

  it('选色后落盘保存，启动时回显已保存颜色', () => {
    expect(source).toMatch(/api\.saveFootprintColors\(next\)/);
    expect(source).toMatch(/resolveFootprintColors\(bootstrap\?\.app\.ui\.footprintColors\)/);
    // 拖动选色盘会连续触发，需防抖后再写 app.json
    expect(source).toMatch(/window\.setTimeout\(\(\) => \{/);
  });

  it('两个选色按钮移到左下角图例的上方，弹层向左展开', () => {
    expect(css).toMatch(/\.fp-legend\s*\{[^}]*left:\s*34px/s);
    expect(css).toMatch(/\.fp-palette\s*\{[^}]*left:\s*34px/s);
    expect(css).toMatch(/\.fp-palette\s*\{[^}]*bottom:\s*82px/s);
    // 按钮改到左侧后，弹层也要跟着向左展开，不能还从右边伸出
    expect(css).toMatch(/\.fp-palette-pop\s*\{[^}]*left:\s*0/s);
  });

  it('选色盘放大，补上自定义颜色提示与恢复初始配色的默认颜色按钮', () => {
    expect(css).toMatch(/\.fp-palette-pop\s*\{[^}]*width:\s*268px/s);
    // 选色区域与色相条加大，拖动更好点按
    expect(css).toMatch(/\.fp-palette-pop \.color-picker-field\s*\{[^}]*height:\s*168px/s);
    expect(css).toMatch(/\.fp-palette-pop \.color-picker-hue\s*\{[^}]*height:\s*16px/s);
    expect(source).toContain('自定义颜色');
    expect(source).toContain('默认颜色');
    expect(source).toContain('commitFootprintColors(DEFAULT_FOOTPRINT_COLORS)');
  });
});

describe('足迹地图渲染性能', () => {
  it('投影轮廓缓存成 Path2D，拖动缩放时不再重复投影所有多边形', () => {
    expect(source).toMatch(/function projectPath\(/);
    expect(source).toMatch(/basePath: projectPath\(/);
    expect(source).toMatch(/ctx\.fill\(basePath\)/);
    expect(source).toMatch(/fctx\.clip\(clipPath\)/);
    expect(source).not.toMatch(/geoPath\(projection, fctx\)/);
    expect(source).not.toMatch(/ctx\.beginPath\(\);\s*path\(/);
  });

  it('拖动、缩放与悬停的重绘合并到动画帧', () => {
    expect(source).toMatch(/const scheduleDraw = useCallback/);
    expect(source).toMatch(/requestAnimationFrame/);
    expect(source).toMatch(/x: drag\.originX \+ dx[\s\S]{0,160}scheduleDraw\(\)/);
    expect(source).toMatch(/scheduleDraw\(\);\s*\};\s*canvas\.addEventListener\('wheel'/);
  });
});
