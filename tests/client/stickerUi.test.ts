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
