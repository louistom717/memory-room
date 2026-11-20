import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = readFileSync(new URL('../../src/client/pages/FootprintPage.tsx', import.meta.url), 'utf8');

describe('点亮城市绘制行政边界', () => {
  it('启动时加载城市边界数据，缺失时不阻断地图', () => {
    expect(source).toMatch(/fetch\('\/geo\/china-cities\.json'\)/);
    expect(source).toMatch(/setBoundaries\(buildCityBoundaryIndex\(/);
    const boundaryAt = source.indexOf("fetch('/geo/china-cities.json')");
    const boundaryBlock = source.slice(boundaryAt, source.indexOf('} catch (err)', boundaryAt));
    // 边界数据在 map 数据加载之后、独立 try 内加载，失败不会触发 map 的 loadError
    expect(boundaryBlock).not.toMatch(/setLoadError/);
  });

  it('边界轮廓缓存成 Path2D，随尺寸与数据版本重建，不参与每帧投影', () => {
    expect(source).toMatch(/cityPaths: Map<string, Path2D>/);
    expect(source).toMatch(/const cityPaths = new Map<string, Path2D>\(\)/);
    expect(source).toMatch(/cityPaths\.set\(code, projectPath\(projection, feature\)\)/);
    expect(source).toMatch(/const \{ projection, basePath, clipPath, chinaPath, cityPaths \} = geoCacheRef\.current/);
    expect(source).toMatch(/boundaryIndex\.size/);
  });

  it('直辖市与特别行政区用省级轮廓，其余用 ADM2 城市边界', () => {
    expect(source).toMatch(/REGION_PROVINCE_BY_CODE/);
    expect(source).toMatch(/provinceFeatureByName\(currentAssets\.china/);
    expect(source).toMatch(/if \(!cityPaths\.has\(code\)\)/);
  });

  it('点亮城市先整块不透明填充并描边，再画城市圆圈与地区名', () => {
    const fillAt = source.indexOf('ctx.fillStyle = litColor;');
    const dotsAt = source.indexOf('// 已点亮的城市');
    const labelsAt = source.indexOf('// 城市名');
    expect(fillAt).toBeGreaterThan(-1);
    expect(dotsAt).toBeGreaterThan(fillAt);
    expect(labelsAt).toBeGreaterThan(dotsAt);
    // 填充只由「已点亮」色决定；描边由独立的「边界线」色控制，改一个不会带走另一个。
    expect(source).toMatch(/const litColor = footprintColors\.lit/);
    expect(source).toMatch(/const borderColor = footprintColors\.border/);
    expect(source).toMatch(/ctx\.fillStyle = litColor;/);
    expect(source).not.toMatch(/footprintAlpha\(litColor/);
    expect(source).toMatch(/ctx\.strokeStyle = footprintAlpha\(borderColor, 0\.7\)/);
    // 填充块内不出现未点亮色：改「未点亮」不会影响已点亮区域的最终观感。
    const fillBlock = source.slice(fillAt, source.indexOf('ctx.restore()', fillAt));
    expect(fillBlock).not.toMatch(/unlitColor/);
    expect(source).toMatch(/for \(const location of lit\) \{\s*const path = cityPaths\.get\(location\.cityCode\);/);
    expect(source).toMatch(/ctx\.fill\(path\);\s*ctx\.stroke\(path\);/);
  });

  it('描边细、屏幕线宽恒定，放大时相对轮廓收细，并保留圆角连接避免锯齿', () => {
    expect(source).toMatch(/ctx\.lineWidth = CITY_BOUNDARY_STROKE\.width \/ view\.scale/);
    expect(source).toMatch(/ctx\.lineJoin = 'round'/);
    expect(source).toMatch(/ctx\.lineCap = 'round'/);
    // 不再把线宽夹回变粗的区间，缩放后屏幕上始终是一条细线
    expect(source).not.toMatch(/CITY_BOUNDARY_STROKE\.(minWidth|maxWidth)/);
  });

  it('边界数据到达后重新绘制，点亮状态变化也会重绘', () => {
    expect(source).toMatch(/boundariesRef\.current = boundaries/);
    expect(source).toMatch(/\}, \[draw, locations, cities, assets, boundaries\]\)/);
  });

  it('南海诸岛小图使用独立文件，不把岛礁混进省界数据', () => {
    expect(source).toMatch(/fetch\('\/geo\/china-south-sea\.json'\)/);
    expect(source).toMatch(/if \(currentAssets\.southSea\) drawInset\(currentAssets\.southSea\)/);
  });
});
