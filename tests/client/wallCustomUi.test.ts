import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const wallPage = readFileSync(new URL('../../src/client/pages/WallPage.tsx', import.meta.url), 'utf8');
const wallCss = readFileSync(new URL('../../src/client/styles/wall.css', import.meta.url), 'utf8');
const api = readFileSync(new URL('../../src/client/api.ts', import.meta.url), 'utf8');

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = wallCss.match(new RegExp(`${escaped}\\s*\\{([\\s\\S]*?)\\}`));
  return match ? match[1] : '';
}

describe('随心贴「自定义」：导入图片做背景板与便签纸', () => {
  it('自定义背景与内置墙纸并列，选照片后铺到画布并随缩放平移', () => {
    expect(wallPage).toMatch(/自定义墙纸/);
    expect(wallPage).toMatch(/title="从照片库选一张图片做整面背景板，也可以先导入"/);
    expect(wallPage).toMatch(/chooseBackground/);
    expect(wallPage).toMatch(/has-custom-bg/);
    expect(wallPage).toMatch(/wallpaperTile \?\? photoThumbUrlById\(backgroundImage, '1600'\)/);
    expect(wallPage).toMatch(/setBackgroundImage\(null\);\s*queueSave\(\{ backgroundImage: null \}\)/);
    expect(rule('.wall-canvas.has-custom-bg::before')).toMatch(/var\(--wall-bg-image\)/);
    expect(rule('.wall-canvas.has-custom-bg::before')).toMatch(/var\(--wall-zoom\)/);
  });

  it('自定义墙纸先合成镜像瓦片再平铺，接缝没有硬边且随缩放同步变化', () => {
    expect(wallPage).toMatch(/buildMirrorWallpaperTile\(photoThumbUrlById\(backgroundImage, '1600'\)\)/);
    expect(wallPage).toMatch(/if \(!cancelled\) setWallpaperTile\(tile\)/);
    const bg = rule('.wall-canvas.has-custom-bg::before');
    // 镜像瓦片是 2×2，因此按 200% 平铺，每张原图仍是一屏宽
    expect(bg).toMatch(/background-size:\s*calc\(200% \* var\(--wall-zoom\)\)/);
    expect(bg).toMatch(/background-repeat:\s*repeat/);
  });

  it('便签纸自定义与内置纸色并列：图片色块 + 导入按钮，选中即换纸', () => {
    expect(wallPage).toMatch(/纸色 \/ 自定义纸/);
    expect(wallPage).toMatch(/customPapers\.map\(\(id\)/);
    expect(wallPage).toMatch(/wall-swatch-add/);
    expect(wallPage).toMatch(/normalizeCustomPapers\(\[\.\.\.customPapersRef\.current, photo\.id\]\)/);
    expect(wallPage).toMatch(/updateSelected\(\{ paperImage: id \}/);
    expect(wallPage).toMatch(/setDraftPaperImage\(id\)/);
    // 选回内置纸色时清掉自定义图片
    expect(wallPage).toMatch(/paperColor: color\.value, paperImage: null/);
  });

  it('导入走照片抽屉，抽屉里可以继续导入新照片', () => {
    expect(wallPage).toMatch(/openDrawer\(\{\s*mode: 'select',\s*multiple: false,\s*title: '选一张照片做背景板/);
    expect(wallPage).toMatch(/title: '选一张照片做便签纸/);
    expect(wallPage).toMatch(/sourceModule: 'wall'/);
  });

  it('便签渲染自定义纸张图片，字迹压在图片之上', () => {
    expect(wallPage).toMatch(/item\.paperImage \? \(\s*<span\s*className="wall-note-paper"/);
    expect(wallPage).toMatch(/photoThumbUrlById\(item\.paperImage\)/);
    const paper = rule('.wall-note-paper');
    expect(paper).toMatch(/position: absolute/);
    expect(paper).toMatch(/inset: 0/);
    expect(paper).toMatch(/opacity:/);
    expect(wallCss).toMatch(/\.wall-note-text,\s*\.wall-note-mark\s*\{[^}]*z-index:\s*1/);
  });

  it('自定义便签纸图片透明度可调，渲染时按保存值压到纸张图片上', () => {
    expect(wallPage).toMatch(/纸张图片透明度/);
    expect(wallPage).toMatch(/clampPaperOpacity\(Number\(event\.target\.value\) \/ 100\)/);
    expect(wallPage).toMatch(/opacity: item\.paperOpacity \?\? WALL_PAPER_OPACITY_DEFAULT/);
  });

  it('保存与回灌都带上自定义字段，照片地址可以由 id 直接拼出', () => {
    expect(wallPage).toMatch(/backgroundImage: string \| null;\s*customPapers: string\[\];/);
    expect(wallPage).toMatch(/setCustomPapers\(normalizeCustomPapers\(wall\.customPapers\)\)/);
    expect(api).toMatch(/backgroundImage\?: string \| null;\s*customPapers\?: string\[\];/);
    expect(api).toMatch(/export function photoThumbUrlById/);
  });
});
