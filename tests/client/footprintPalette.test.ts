import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = readFileSync(new URL('../../src/client/pages/FootprintPage.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/footprint.css', import.meta.url), 'utf8');

describe('单城自定义颜色', () => {
  it('城市面板提供「自定义颜色」选色盘与「恢复默认」，仅作用于当前城市', () => {
    expect(source).toMatch(/<h4>颜色<\/h4>/);
    expect(source).toMatch(/aria-expanded=\{cityColorOpen\}/);
    expect(source).toMatch(/\n\s+自定义颜色\n/);
    expect(source).toMatch(/label=\{`\$\{selectedCity\.nameZh\}的自定义颜色`\}/);
    expect(source).toMatch(/value=\{cityColor \?\? footprintColors\.lit\}/);
    expect(source).toMatch(/onClick=\{\(\) => patchCityColor\(null\)\}/);
    expect(source).toMatch(/\n\s+恢复默认\n/);
  });

  it('保存走 PATCH /api/locations 的 color 字段，并先乐观更新本地列表', () => {
    expect(source).toMatch(/const patchCityColor = \(color: string \| null\)/);
    expect(source).toMatch(/queryClient\.setQueryData<\{ locations: Location\[\]; notes: Note\[\] \}>\(\['locations'\]/);
    expect(source).toMatch(/api\s*\.updateLocation\(id, \{ color \}\)/);
  });

  it('全局「恢复默认颜色」只重置全局三档，不触碰单城颜色', () => {
    expect(source).toMatch(/commitFootprintColors\(DEFAULT_FOOTPRINT_COLORS\)/);
    // 单城的恢复默认只清当前城市的 color，不调用全局重置。
    const resetBlock = source.split('恢复默认')[1] ?? '';
    expect(resetBlock).not.toMatch(/commitFootprintColors/);
  });
});

describe('两套渲染分支', () => {
  it('两种地图共用同一套不透明配色，不再按模式分叉', () => {
    // 点亮填充与边界描边都直接取用户色；单城颜色优先，未设置才用全局「已点亮」。
    expect(source).toMatch(/ctx\.fillStyle = resolveCityLitColor\(location\.color, litColor\);/);
    expect(source).toMatch(/ctx\.strokeStyle = borderColor;/);
    expect(source).not.toMatch(/CHINA_LIT_FILL_ALPHA|litAreaFill|footprintAlpha/);
    // 模式分支只在几何缓存与按钮上，不再用来切换颜色。
    expect(source).not.toMatch(
      /mode === 'china' \? (?:footprintAlpha|litColor|borderColor|litAreaFill)/,
    );
  });

  it('海面与陆地都直接由未点亮色派生，两种模式没有各用一套底色', () => {
    expect(source).toMatch(/ocean\.addColorStop\(0, footprintShade\(unlitColor, 255, 0\.45\)\)/);
    expect(source).toMatch(/ocean\.addColorStop\(1, unlitColor\)/);
    expect(source).toMatch(/ctx\.fillStyle = footprintShade\(unlitColor, 0, 0\.08\)/);
    expect(source).not.toMatch(/mode === 'world' \? '#/);
  });
});

describe('蓝色基调与三档解耦', () => {
  it('页面底色与图例默认值与地图默认三档一致，统一是蓝色系', () => {
    expect(css).toMatch(/\.footprint\s*\{[^}]*background:\s*#dce8eb/);
    expect(css).toMatch(/\.fp-legend-dot\s*\{[^}]*background:\s*#0f2f45/);
    expect(css).toMatch(/\.fp-legend-swatch\s*\{[^}]*background:\s*#4a8fa6/);
    expect(css).toMatch(/\.fp-legend-line\s*\{[^}]*background:\s*#a9cfd9/);
  });

  it('海陆只由未点亮派生，海岸线与边界只取边界线色，点亮只用于填充与标记', () => {
    expect(source).toMatch(/ocean\.addColorStop\(0, footprintShade\(unlitColor, 255, 0\.45\)\)/);
    expect(source).toMatch(/ctx\.fillStyle = footprintShade\(unlitColor, 0, 0\.08\)/);
    // 底图阶段（海面与陆地填充）完全不引用点亮色；轮廓描边只取边界线色。
    const baseStart = source.indexOf('// 底图：海面与陆地');
    const baseBlock = source.slice(
      baseStart,
      source.indexOf("if (mode === 'china')", baseStart),
    );
    expect(baseBlock.length).toBeGreaterThan(0);
    expect(baseBlock).not.toMatch(/\blitColor\b/);
    expect(baseBlock).toMatch(/ctx\.strokeStyle = borderColor;/);
    // 点亮色与边界色不会被拿去派生海陆；边界色只允许为自己的线条加深（南海海上国境线）。
    expect(source).not.toMatch(/footprintShade\(litColor/);
    expect(source).not.toMatch(/ocean\.addColorStop\([^;]*footprintShade\(borderColor/);
    expect(source).not.toMatch(/ctx\.fillStyle = footprintShade\(borderColor/);
    expect(source).toMatch(/ctx\.fillStyle = footprintShade\(unlitColor, 0, 0\.08\)/);
  });
});

describe('无雾层', () => {
  it('两种模式都不再绘制雾层、散雾遮罩或隐藏画布', () => {
    expect(source).not.toMatch(/fogRef|fctx|drawImage\(fog/);
    expect(source).not.toMatch(/globalCompositeOperation = 'destination-out'/);
    expect(source).not.toMatch(/fp-hidden-canvas/);
    expect(source).not.toMatch(/雾会从/);
    expect(css).not.toMatch(/fp-hidden-canvas/);
  });

  it('未点亮区域直接清晰可见：底图之后直接描省界，没有中间覆盖层', () => {
    const landAt = source.indexOf('ctx.fill(basePath)');
    const provinceAt = source.indexOf('chinaProvinceStroke(view.scale, borderColor)');
    expect(landAt).toBeGreaterThan(-1);
    expect(provinceAt).toBeGreaterThan(landAt);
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
    expect(css).toMatch(/\.fp-legend-dot\s*\{[^}]*background:\s*#0f2f45/);
  });

  it('图例为已点亮、未点亮、边界线各给出一个样本', () => {
    expect(source).toMatch(/className="fp-legend-dot" style=\{\{ background: footprintColors\.lit \}\}/);
    expect(source).toMatch(/className="fp-legend-swatch" style=\{\{ background: footprintColors\.unlit \}\}/);
    expect(source).toMatch(/className="fp-legend-line" style=\{\{ background: footprintColors\.border \}\}/);
    expect(source).toMatch(/已点亮[\s\S]{0,220}未点亮[\s\S]{0,220}边界线/);
    // 未点亮样本需要描边才在浅色图例底上可见；边界线样本是短横线。
    expect(css).toMatch(/\.fp-legend-swatch\s*\{[^}]*border:\s*1px solid/);
    expect(css).toMatch(/\.fp-legend-line\s*\{[^}]*height:\s*2px/);
  });

  it('不再绘制圆形波纹与逐帧扩散动画', () => {
    expect(source).not.toMatch(/pulseRef/);
    expect(source).not.toMatch(/波纹/);
    expect(source).not.toMatch(/easeOut/);
    expect(source).not.toMatch(/const pulse =/);
  });
});

describe('足迹配色可更改并持久化', () => {
  it('「自定义颜色」按钮位于右上角搜索与缩放之间，弹层向下展开', () => {
    expect(source).toMatch(/自定义颜色/);
    expect(source).not.toMatch(/更改颜色/);
    // 位置：右上角，计数与缩放控件之间；移动端同步上移。
    expect(css).toMatch(/\.fp-palette\s*\{[^}]*right:\s*34px/);
    expect(css).toMatch(/\.fp-palette\s*\{[^}]*top:\s*72px/);
    expect(css).toMatch(/@media \(max-width: 900px\)[\s\S]*?\.fp-palette\s*\{[^}]*top:\s*60px/);
    // 弹层从按钮下方展开，不再向上顶。
    expect(css).toMatch(/\.fp-palette-box\s*\{[^}]*top:\s*calc\(100% \+ 8px\)/);
    expect(css).not.toMatch(/\.fp-palette-box\s*\{[^}]*bottom:\s*calc\(100% \+ 8px\)/);
  });

  it('「自定义颜色」框内含已点亮、未点亮、边界线三个独立按钮与恢复默认', () => {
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

  it('切换世界/中国模式不会重置或改写自定义配色', () => {
    const switchAt = source.indexOf('const switchMode = (next: ');
    expect(switchAt).toBeGreaterThan(-1);
    const switchBody = source.slice(switchAt, switchAt + 260);
    expect(switchBody).toMatch(/setMode\(next\)/);
    expect(switchBody).not.toMatch(/commitFootprintColors|setFootprintColors|DEFAULT_FOOTPRINT_COLORS/);
    // 配色变化会触发重绘，两种模式都用同一份用户配色。
    expect(source).toMatch(/\[mode, footprintColors\.lit, footprintColors\.unlit, footprintColors\.border\]/);
  });
});

describe('足迹地图渲染性能', () => {
  it('投影轮廓缓存成 Path2D，拖动缩放时不再重复投影所有多边形', () => {
    expect(source).toMatch(/function projectPath\(/);
    expect(source).toMatch(/basePath: projectPath\(/);
    expect(source).toMatch(/ctx\.fill\(basePath\)/);
    expect(source).not.toMatch(/clipPath|fctx/);
    expect(source).not.toMatch(/ctx\.beginPath\(\);\s*path\(/);
  });

  it('拖动、缩放与悬停的重绘合并到动画帧', () => {
    expect(source).toMatch(/const scheduleDraw = useCallback/);
    expect(source).toMatch(/requestAnimationFrame/);
    expect(source).toMatch(/x: drag\.originX \+ dx[\s\S]{0,160}scheduleDraw\(\)/);
    expect(source).toMatch(/scheduleDraw\(\);\s*\};\s*canvas\.addEventListener\('wheel'/);
  });
});
