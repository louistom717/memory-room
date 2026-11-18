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
    expect(source.slice(provinceAt, provinceAt + 260)).toMatch(/currentAssets\.china/);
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
    expect(source).not.toMatch(/requestAnimationFrame/);
  });
});
