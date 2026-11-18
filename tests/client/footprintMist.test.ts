import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = readFileSync(new URL('../../src/client/pages/FootprintPage.tsx', import.meta.url), 'utf8');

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
