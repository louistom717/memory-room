import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const wallPage = readFileSync(new URL('../../src/client/pages/WallPage.tsx', import.meta.url), 'utf8');
const wallCss = readFileSync(new URL('../../src/client/styles/wall.css', import.meta.url), 'utf8');
const apiSource = readFileSync(new URL('../../src/client/api.ts', import.meta.url), 'utf8');

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = wallCss.match(new RegExp(`${escaped}\\s*\\{([\\s\\S]*?)\\}`));
  return match ? match[1] : '';
}

describe('随心贴「多面墙」：墙面选择栏与墙纸选择栏分区', () => {
  it('先渲染墙面选择栏，再渲染墙纸选择栏，两栏结构分明', () => {
    const tabsAt = wallPage.indexOf('className="wall-tabs"');
    const papersAt = wallPage.indexOf('className="wall-wallpapers"');
    expect(tabsAt).toBeGreaterThan(-1);
    expect(papersAt).toBeGreaterThan(-1);
    expect(tabsAt).toBeLessThan(papersAt);
    expect(wallPage).toMatch(/role="tablist" aria-label="墙面"/);
    expect(rule('.wall-tabs')).toMatch(/display: flex/);
    expect(rule('.wall-tab.is-active')).toMatch(/background|color|border/);
  });

  it('墙面选择栏列出所有墙，可切换、可新建，当前墙面有选中态', () => {
    expect(wallPage).toMatch(/walls\.map\(\(entry, index\) =>/);
    expect(wallPage).toMatch(/switchWall\(entry\.wallId\)/);
    expect(wallPage).toMatch(/wall-tab \$\{entry\.wallId === currentWallId \? 'is-active' : ''\}/);
    expect(wallPage).toMatch(/aria-selected=\{entry\.wallId === currentWallId\}/);
    expect(wallPage).toMatch(/className="wall-tab-add"[^>]*onClick=\{\(\) => void addWall\(\)\}/);
  });

  it('最后一面墙的删除按钮禁用，其余墙可删除', () => {
    expect(wallPage).toMatch(/disabled=\{walls\.length <= 1\}/);
    expect(wallPage).toMatch(/title=\{walls\.length <= 1 \? '最后一面墙不能删除' : '删除这面墙'\}/);
    expect(wallPage).toMatch(/removeWall\(entry\.wallId\)/);
  });

  it('墙纸栏保留三款预设并支持加号新增、删除自定义墙纸，切换只改当前墙', () => {
    expect(wallPage).toMatch(/WALLPAPER_KEYS\.map\(\(key\) =>/);
    expect(wallPage).toMatch(/customWallpapers\.map\(\(photoId\) =>/);
    expect(wallPage).toMatch(/wall-paper-add[\s\S]{0,160}chooseBackground/);
    expect(wallPage).toMatch(/removeCustomWallpaper\(photoId\)/);
    expect(rule('.wall-paper-custom')).toMatch(/display:/);
  });

  it('切换墙面前先落盘，避免未保存的便签串到新墙', () => {
    const switchBlock = wallPage.slice(
      wallPage.indexOf('const switchWall = async'),
      wallPage.indexOf('const addWall = async'),
    );
    expect(switchBlock).toMatch(/await flush\(\)/);
    expect(switchBlock).toMatch(/loadWall\(target\)/);
    expect(switchBlock).toMatch(/api\.selectWall\(wallId\)/);
  });
});

describe('随心贴「墙面命名」', () => {
  it('右键墙面页签弹出菜单，提供重命名入口', () => {
    expect(wallPage).toMatch(/onContextMenu=\{\(event\) => \{[\s\S]{0,140}setWallMenu\(\{/);
    expect(wallPage).toMatch(/className="wall-context-menu"/);
    expect(wallPage).toMatch(/重命名这面墙/);
    expect(wallPage).toMatch(/renameWall\(wallMenu\.wallId\)/);
    expect(rule('.wall-context-menu')).toMatch(/position: fixed/);
    expect(rule('.wall-context-menu')).toMatch(/z-index/);
    expect(rule('.wall-context-item')).toMatch(/cursor: pointer/);
  });

  it('新建墙面时先让用户起名，取消则不再新建', () => {
    const addBlock = wallPage.slice(
      wallPage.indexOf('const addWall = async'),
      wallPage.indexOf('const renameWall = async'),
    );
    expect(addBlock).toMatch(/window\.prompt\('给新墙面起个名字'/);
    expect(addBlock).toMatch(/if \(named === null\) return;/);
    expect(addBlock).toMatch(/api\.createWall\(named\.trim\(\) \|\| undefined\)/);
    expect(addBlock).toMatch(/nextWallName\(wallsRef\.current\)/);
  });

  it('改名走专用接口，只更新墙面列表不动便签', () => {
    const renameBlock = wallPage.slice(
      wallPage.indexOf('const renameWall = async'),
      wallPage.indexOf('const removeWall = async'),
    );
    expect(renameBlock).toMatch(/window\.prompt\('给这面墙起个名字'/);
    expect(renameBlock).toMatch(/await flush\(\)/);
    expect(renameBlock).toMatch(/api\.renameWall\(wallId, next\.trim\(\) \|\| null\)/);
    expect(renameBlock).not.toMatch(/loadWall\(/);
    expect(renameBlock).toMatch(/setWalls\(saved\.walls\)/);
  });

  it('页签显示自定义名称，持久化由 createWall / renameWall 接口承担', () => {
    expect(wallPage).toMatch(/\{wallDisplayName\(entry, index\)\}/);
    expect(apiSource).toMatch(/createWall: \(name\?: string\)/);
    expect(apiSource).toMatch(/renameWall: \(wallId: string, name: string \| null\)/);
    expect(apiSource).toMatch(/jsonInit\('PATCH', \{ name \}\)/);
  });
});
