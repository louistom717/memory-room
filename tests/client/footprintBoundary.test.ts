import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = readFileSync(new URL('../../src/client/pages/FootprintPage.tsx', import.meta.url), 'utf8');

describe('点亮城市绘制行政边界', () => {
  it('启动时加载同源市块数据，县级补充边界缺失时不阻断地图', () => {
    expect(source).toMatch(/fetch\('\/geo\/china-prefectures\.json'\)/);
    expect(source).toMatch(/if \(!worldRes\.ok \|\| !chinaRes\.ok \|\| !prefectureRes\.ok \|\| !cityRes\.ok\)/);
    expect(source).toMatch(/fetch\('\/geo\/china-cities\.json'\)/);
    expect(source).toMatch(/setBoundaries\(buildCityBoundaryIndex\(/);
    const boundaryAt = source.indexOf("fetch('/geo/china-cities.json')");
    const boundaryBlock = source.slice(boundaryAt, source.indexOf('} catch (err)', boundaryAt));
    // 县级补充数据在 map 数据加载之后、独立 try 内加载，失败不会触发 map 的 loadError
    expect(boundaryBlock).not.toMatch(/setLoadError/);
  });

  it('边界轮廓缓存成 Path2D，随尺寸与市块数量重建，不参与每帧投影', () => {
    expect(source).toMatch(/cityPaths: Map<string, Path2D>/);
    expect(source).toMatch(/const cityPaths = new Map<string, Path2D>\(\)/);
    expect(source).toMatch(/cityPaths\.set\(code, projectPath\(projection, feature\)\)/);
    expect(source).toMatch(/const \{ projection, basePath, chinaPath, cityOutline, cityPaths \} = geoCacheRef\.current/);
    expect(source).toMatch(/prefectureKey/);
    expect(source).toMatch(/boundaryIndex\.size/);
  });

  it('全部市块合成一条市界路径，未点亮市界一次描完；台湾省级单元不重复描边', () => {
    expect(source).toMatch(/cityOutline = new Path2D\(\)/);
    expect(source).toMatch(/for \(const feature of currentAssets\.prefectures\.features\)/);
    expect(source).toMatch(/cityOutline\.addPath\(path\)/);
    expect(source).toMatch(/properties\?\.level !== 'province'\) cityOutline\.addPath\(path\)/);
    expect(source).toMatch(/if \(cityOutline\) \{[\s\S]{0,160}ctx\.stroke\(cityOutline\)/);
  });

  it('省界与市块在进入投影前都先修正环向，d3 才不会反向填满画布', () => {
    expect(source).toMatch(
      /const china = rewindForD3\(\(await chinaRes\.json\(\)\) as FeatureCollection<Geometry>\)/,
    );
    expect(source).toMatch(
      /const prefectures = rewindForD3\(\(await prefectureRes\.json\(\)\) as FeatureCollection<Geometry>\)/,
    );
    expect(source).toMatch(
      /rewindForD3\(\(await southSeaRes\.json\(\)\) as FeatureCollection<Geometry>\)/,
    );
    expect(source).toMatch(/buildCityBoundaryIndex\(rewindForD3\(/);
  });

  it('直辖市与特别行政区用省级轮廓，地级市直接复用市块轮廓', () => {
    expect(source).toMatch(/REGION_PROVINCE_BY_CODE/);
    expect(source).toMatch(/provinceFeatureByName\(currentAssets\.china/);
    expect(source).toMatch(/for \(const code of properties\?\.codes \?\? \[\]\)/);
    expect(source).toMatch(/if \(!cityPaths\.has\(code\)\)/);
  });

  it('两模式共用同一套不透明填充与描边，不再有 30% 叠色分支', () => {
    // 填充只取「已点亮」、描边只取「边界线」，都是不透明实色。
    expect(source).toMatch(/const litColor = footprintColors\.lit/);
    expect(source).toMatch(/const unlitColor = footprintColors\.unlit/);
    expect(source).toMatch(/const borderColor = footprintColors\.border/);
    expect(source).toMatch(/ctx\.fillStyle = resolveCityLitColor\(location\.color, litColor\);/);
    expect(source).toMatch(/ctx\.strokeStyle = borderColor;/);
    // 旧的按模式叠色、半透明工具与写死颜色全部移除，避免再次耦合。
    expect(source).not.toMatch(/CHINA_LIT_FILL_ALPHA|litAreaFill|footprintAlpha/);
    // 模式分支只在几何缓存与按钮上，不再用来切换颜色。
    expect(source).not.toMatch(
      /mode === 'china' \? (?:footprintAlpha|litColor|borderColor|litAreaFill)/,
    );

    const fillAt = source.indexOf('ctx.fillStyle = resolveCityLitColor(location.color, litColor);');
    const unlitCityAt = source.indexOf('ctx.stroke(cityOutline)');
    const provinceAt = source.indexOf('ctx.stroke(chinaPath);');
    const dotsAt = source.indexOf('// 已点亮的城市');
    const labelsAt = source.indexOf('// 城市名');
    expect(fillAt).toBeGreaterThan(-1);
    // 绘制顺序：点亮填充 → 未点亮市界（淡） → 省界/国境线（浓） → 标记点 → 城市名
    expect(unlitCityAt).toBeGreaterThan(fillAt);
    expect(provinceAt).toBeGreaterThan(unlitCityAt);
    expect(dotsAt).toBeGreaterThan(provinceAt);
    expect(labelsAt).toBeGreaterThan(dotsAt);
    // 点亮区域在城市几何上整块填充，不描城市自己的轮廓（市界随后统一描）。
    expect(source).toMatch(
      /for \(const location of lit\) \{\s*const path = cityPaths\.get\(location\.cityCode\);\s*if \(!path\) continue;[\s\S]{0,160}ctx\.fill\(path\);/,
    );
    // 省界颜色由「边界线」传入，不再内置写死。
    expect(source).not.toMatch(/CHINA_PROVINCE_STROKE\.color/);
    // 点亮标记同样按单城色/全局 litColor 取不透明实色，两种模式共用。
    expect(source).toMatch(
      /\/\/ 已点亮的城市[\s\S]{0,800}ctx\.fillStyle = resolveCityLitColor\(location\.color, litColor\);/,
    );
  });

  it('市界分两层：未点亮更淡更细、已点亮更浓稍粗；颜色仍只取「边界线」一档', () => {
    // 未点亮：低不透明度 + 细线；已点亮：不透明度 1 + 稍粗。
    expect(source).toMatch(/const unlitCity = chinaCityStroke\(view\.scale, false\)/);
    expect(source).toMatch(/const litCity = chinaCityStroke\(view\.scale, true\)/);
    expect(source).toMatch(/ctx\.globalAlpha = unlitCity\.alpha;/);
    expect(source).toMatch(/ctx\.lineWidth = unlitCity\.lineWidth \/ view\.scale/);
    expect(source).toMatch(/ctx\.lineWidth = litCity\.lineWidth \/ view\.scale/);
    // 市界不再使用旧的单一常量，也没有另起一档配色。
    expect(source).not.toMatch(/CITY_BOUNDARY_STROKE\.width/);
    expect(source).not.toMatch(/chinaCityStroke\([^)]*borderColor/);
    // 省界/国境线同样按缩放收敛，颜色仍由 borderColor 传入。
    expect(source).toMatch(/ctx\.strokeStyle = province\.color;/);
    expect(source).toMatch(/ctx\.lineWidth = province\.lineWidth \/ view\.scale/);
    expect(source).toMatch(/ctx\.lineJoin = 'round'/);
    expect(source).toMatch(/ctx\.lineCap = 'round'/);
  });

  it('边界数据到达后重新绘制，点亮状态变化也会重绘', () => {
    expect(source).toMatch(/boundariesRef\.current = boundaries/);
    expect(source).toMatch(/\}, \[draw, locations, cities, assets, boundaries\]\)/);
  });

  it('南海诸岛与海上国境线由独立文件承载，小图分别描绘岛礁与国境线', () => {
    expect(source).toMatch(/fetch\('\/geo\/china-south-sea\.json'\)/);
    expect(source).toMatch(
      /rewindForD3\(\(await southSeaRes\.json\(\)\) as FeatureCollection<Geometry>\)/,
    );
    // 岛礁与海上国境线靠 kind 区分：岛礁填充 + 细描边，国境线单独描粗。
    expect(source).toMatch(/kind === 'maritime-boundary'\) continue/);
    expect(source).toMatch(/kind !== 'maritime-boundary'\) continue/);
    expect(source).toMatch(/ctx\.lineWidth = 1\.2;/);
    // 小图取景范围来自共享取景框，覆盖完整南海而不是固定 105–125°E / 2–24°N。
    expect(source).toMatch(/chinaSouthSeaFrame\(\)/);
    expect(source).not.toMatch(/\[105, 2\]/);
  });

  it('主图保留「南海诸岛」标注，但不再画虚线箭头', () => {
    expect(source).not.toMatch(/ctx\.setLineDash\(\[4, 4\]\)/);
    expect(source).not.toMatch(/leaderColor/);
    // 标注文字、小图标题与图例保持原样。
    expect(source).toMatch(/ctx\.strokeText\('南海诸岛'/);
    expect(source).toMatch(/ctx\.fillText\('南海诸岛'/);
    expect(source).toMatch(/ctx\.fillText\('含海上国境线'/);
    expect(source).toMatch(/南海诸岛与海上国境线见右下小图/);
    // 标注仍只在海南附近、小图左侧出现，避免压在小图上。
    expect(source).toMatch(/anchor\.x < insetX - 56/);
  });
});
