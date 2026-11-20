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
    expect(source).toMatch(/const \{ projection, basePath, chinaPath, cityPaths \} = geoCacheRef\.current/);
    expect(source).toMatch(/boundaryIndex\.size/);
  });

  it('直辖市与特别行政区用省级轮廓，其余用 ADM2 城市边界', () => {
    expect(source).toMatch(/REGION_PROVINCE_BY_CODE/);
    expect(source).toMatch(/provinceFeatureByName\(currentAssets\.china/);
    expect(source).toMatch(/if \(!cityPaths\.has\(code\)\)/);
  });

  it('两模式共用同一套不透明填充与描边，不再有 30% 叠色分支', () => {
    // 填充只取「已点亮」、描边只取「边界线」，都是不透明实色。
    expect(source).toMatch(/const litColor = footprintColors\.lit/);
    expect(source).toMatch(/const unlitColor = footprintColors\.unlit/);
    expect(source).toMatch(/const borderColor = footprintColors\.border/);
    expect(source).toMatch(/ctx\.fillStyle = litColor;/);
    expect(source).toMatch(/ctx\.strokeStyle = borderColor;/);
    // 旧的按模式叠色、半透明工具与写死颜色全部移除，避免再次耦合。
    expect(source).not.toMatch(/CHINA_LIT_FILL_ALPHA|litAreaFill|footprintAlpha/);
    // 模式分支只在几何缓存与按钮上，不再用来切换颜色。
    expect(source).not.toMatch(
      /mode === 'china' \? (?:footprintAlpha|litColor|borderColor|litAreaFill)/,
    );

    const fillAt = source.indexOf('ctx.fillStyle = litColor;');
    const dotsAt = source.indexOf('// 已点亮的城市');
    const labelsAt = source.indexOf('// 城市名');
    expect(fillAt).toBeGreaterThan(-1);
    expect(dotsAt).toBeGreaterThan(fillAt);
    expect(labelsAt).toBeGreaterThan(dotsAt);
    // 城市区域填充块只在 China 分支内（世界模式没有市级几何，只画点位），
    // 但配色规则不再按模式分支。
    const chinaAt = source.lastIndexOf("if (mode === 'china')", fillAt);
    const blockEnd = source.indexOf('ctx.restore()', fillAt);
    expect(chinaAt).toBeGreaterThan(-1);
    expect(source.slice(chinaAt, blockEnd)).toContain('ctx.fillStyle = litColor;');
    expect(source.slice(chinaAt, blockEnd)).toContain('ctx.strokeStyle = borderColor;');
    // 世界模式的点亮标记同样是不透明的 litColor。
    expect(source.indexOf('ctx.fillStyle = litColor;', blockEnd)).toBeGreaterThan(blockEnd);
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
