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
    const chinaFog = source.match(/footprintAlpha\(unlitColor, mode === 'world' \? 0\.93 : ([\d.]+)\)/);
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
  it('点亮标记使用统一的高对比色，图例颜色同步', () => {
    expect(source).toMatch(/const litColor = footprintColors\.lit/);
    expect(source).toMatch(/style=\{\{ background: footprintColors\.lit \}\}/);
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

describe('足迹配色可更改并持久化', () => {
  it('「更改颜色」框内含已点亮、未点亮、边界线三个独立按钮与恢复默认', () => {
    expect(source).toMatch(/更改颜色/);
    expect(source).toMatch(/\{ key: 'lit', label: '已点亮'/);
    expect(source).toMatch(/\{ key: 'unlit', label: '未点亮'/);
    expect(source).toMatch(/\{ key: 'border', label: '边界线'/);
    expect(source).toMatch(/恢复默认颜色/);
    expect(source).toMatch(/<ColorPicker/);
    expect(css).toMatch(/\.fp-palette-box\s*\{/);
    expect(css).toMatch(/\.fp-swatch\.on\s*\{/);
    expect(css).toMatch(/\.fp-swatch i\.line\s*\{/);
  });

  it('三个按钮只改自己那一档颜色，点恢复默认时一次性回到三档默认值', () => {
    // 展开现有配色，只替换被点中的 colorTarget 字段，其余两档原样保留。
    expect(source).toMatch(/\{ \.\.\.footprintColors, \[colorTarget\]: hex \}/);
    expect(source).toMatch(/commitFootprintColors\(DEFAULT_FOOTPRINT_COLORS\)/);
    expect(source).toMatch(/setColorTarget\(null\);\s*commitFootprintColors\(DEFAULT_FOOTPRINT_COLORS\)/);
  });

  it('配色写回 app.json，重启或离开页面再回来都回显保存值', () => {
    expect(source).toMatch(/api\s*\.saveFootprintColors\(next\)/);
    expect(source).toMatch(/setFootprintColors\(resolveFootprintColors\(bootstrap\?\.app\.ui\.footprintColors\)\)/);
    expect(source).toMatch(/resolveFootprintColors\(bootstrap\?\.app\.ui\.footprintColors\)/);
    expect(source).toMatch(/setQueryData<Bootstrap>\(\['bootstrap'\]/);
    expect(source).toMatch(/if \(colorSaveTimer\.current !== null\) window\.clearTimeout/);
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
