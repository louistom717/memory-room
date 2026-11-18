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
    const chinaFog = source.match(/mode === 'world' \? 'rgba\(233, 231, 224, [\d.]+\)' : 'rgba\(230, 228, 221, ([\d.]+)\)'/);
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
    expect(source).toMatch(/LIT_CITY_COLOR/);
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
