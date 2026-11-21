import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (rel: string) => readFileSync(new URL(`../../src/client/${rel}`, import.meta.url), 'utf8');

const wallPage = read('pages/WallPage.tsx');
const shelf = read('components/StickerShelf.tsx');
const studio = read('components/StickerStudio.tsx');
const wallCss = read('styles/wall.css');

describe('贴纸：抠图预览、手动补救与贴纸库', () => {
  it('随心贴头部有贴纸库入口，面板挂在页面上', () => {
    expect(wallPage).toMatch(/贴纸库/);
    expect(wallPage).toMatch(/onClick=\{\(\) => setShelfOpen\(true\)\}/);
    expect(wallPage).toMatch(/<StickerShelf open=\{shelfOpen\}/);
  });

  it('导入图片后调用本地抠图接口，并能按住对比原图', () => {
    expect(studio).toMatch(/api\s*\.cutout\(file, file\.name\)/);
    expect(studio).toContain('按住看原图');
    expect(studio).toMatch(/className="sticker-studio-original"/);
  });

  it('支持擦掉多余与找回误删两种笔刷', () => {
    expect(studio).toContain("type BrushMode = 'erase' | 'restore'");
    expect(studio).toMatch(/globalCompositeOperation = 'destination-out'/);
    expect(studio).toMatch(/ctx\.drawImage\(base, 0, 0\)/);
    expect(studio).toMatch(/擦掉多余/);
    expect(studio).toMatch(/找回误删/);
  });

  it('抠图失败能退回原图当贴纸，流程不中断', () => {
    expect(studio).toMatch(/没识别出明显主体/);
    expect(studio).toMatch(/用原图做贴纸/);
    expect(studio).toContain("source: useOriginal ? 'original' : 'cutout'");
  });

  it('保存后回灌墙面数据不会收起编辑面板，只有选中项消失或点外侧才收起', () => {
    expect(wallPage).toMatch(/setSelectedId\(\(current\) => keepWallSelection\(current, wall\.items\)\)/);
    expect(wallPage).toMatch(/target\.closest\('\.wall-inspector'\)/);
    expect(wallPage).toMatch(/document\.addEventListener\('pointerdown', onPointerDown\)/);
  });

  it('命名后保存进贴纸库，库里能改名与删除', () => {
    expect(studio).toMatch(/api\s*\.createSticker\(/);
    expect(studio).toMatch(/value=\{name\}/);
    expect(shelf).toMatch(/api\s*\.renameSticker\(/);
    expect(shelf).toMatch(/api\s*\.deleteSticker\(/);
    expect(shelf).toMatch(/api\.stickerUrl\(sticker\.id\)/);
  });

  it('面板与画布有对应样式', () => {
    expect(wallCss).toMatch(/\.sticker-shelf\s*\{/);
    expect(wallCss).toMatch(/\.sticker-studio-canvas\s*\{[^}]*touch-action:\s*none/);
    expect(wallCss).toMatch(/\.sticker-shelf-grid\s*\{/);
  });
});

describe('贴纸：上墙交互', () => {
  it('贴纸作为独立元素贴在墙的世界层里（跟随缩放平移）', () => {
    // 与便签、拍立得同一层，随 wall-world 的 transform 一起缩放平移
    expect(wallPage).toMatch(/item\.type === 'sticker'/);
    expect(wallPage).toMatch(/className=\{`wall-sticker /);
    expect(wallPage).toMatch(/left: `\$\{item\.x \* 100\}%`/);
    expect(wallPage).toMatch(/zIndex: item\.zIndex/);
    expect(wallPage).toMatch(/WALL_STICKER_BASE \* item\.scale/);
  });

  it('可拖动、可拖右下角改大小，并复用同一套选中与保存逻辑', () => {
    expect(wallPage).toMatch(/onPointerDown=\{\(event\) => beginDrag\(event, item\)\}/);
    expect(wallPage).toMatch(/className="wall-sticker-resize"/);
    expect(wallPage).toMatch(/onPointerDown=\{\(event\) => beginResize\(event, item\)\}/);
    expect(wallPage).toMatch(/entry\.type === 'sticker' && item\.type === 'sticker'/);
    expect(wallPage).toMatch(/if \(moved\) queueSave\(\{ items: itemsRef\.current \}\)/);
  });

  it('从贴纸库贴上墙，按原比例初始化', () => {
    expect(wallPage).toMatch(/onPick=\{addStickerToWall\}/);
    expect(wallPage).toMatch(/type: 'sticker'/);
    expect(wallPage).toMatch(/height: clampWallShape\(sticker\.height \/ sticker\.width\)/);
    expect(shelf).toMatch(/onPick\(sticker\)/);
    expect(shelf).toMatch(/贴上墙/);
  });

  it('贴纸、便签与拍立得共用整圈 -180°～180° 旋转', () => {
    expect(wallPage).toContain('min={-180}');
    expect(wallPage).toContain('max={180}');
    expect(wallPage).toMatch(/旋转 <em>\{selected\.rotation\.toFixed\(1\)\}°<\/em>/);
    expect(wallPage).not.toContain('min={-15}');
    expect(wallPage).not.toContain('max={15}');
    expect(wallPage).not.toContain('歪一点');
  });

  it('大小只靠拖右下角把手，右侧不再有“大小”滑杆', () => {
    expect(wallPage).not.toContain('大小 <em>');
    expect(wallPage).not.toContain('clampWallScale');
    expect(wallPage).toContain('resizeWallShape(originWidth, originHeight, dx, dy)');
    expect(wallPage).toMatch(/className="wall-note-resize"/);
    expect(wallPage).toMatch(/className="wall-polaroid-resize"/);
    expect(wallPage).toMatch(/className="wall-sticker-resize"/);
  });

  it('贴纸被删掉时墙上不留坏图，层级与信息栏可用', () => {
    expect(wallPage).toMatch(/if \(!sticker\) return null/);
    expect(wallPage).toMatch(/selected\.type === 'sticker' \? '贴纸'/);
    expect(wallCss).toMatch(/\.wall-sticker\s*\{/);
    expect(wallCss).toMatch(/\.wall-sticker-resize\s*\{/);
  });
});
