import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { afterEach, describe, expect, it } from 'vitest';
import { findFontFile, resolveFontDirs } from '../../src/server/media/pdf.ts';
import { cleanupDir, tempDir } from './helpers.ts';

const temps: string[] = [];

async function makeTemp(prefix: string): Promise<string> {
  const dir = await tempDir(prefix);
  temps.push(dir);
  return dir;
}

/** 造一个假字体文件；探测只关心文件是否存在，不解析内容。 */
async function touchFont(dir: string, name: string): Promise<string> {
  const file = path.join(dir, ...name.split('/'));
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, Buffer.from('fake-font'));
  return file;
}

afterEach(async () => {
  await Promise.all(temps.splice(0).map((dir) => cleanupDir(dir)));
});

describe('PDF 字体目录探测顺序', () => {
  it('显式 MEMORY_FONT_DIR 排第一，其后依次是 cwd 与应用根目录的 public/dist', () => {
    const cwd = path.resolve('D:/app/work');
    const appRoot = path.resolve('D:/app/root');
    const explicit = path.resolve('D:/fonts/custom');
    const dirs = resolveFontDirs({ env: { MEMORY_FONT_DIR: explicit }, cwd, appRoot });
    expect(dirs).toEqual([
      explicit,
      path.join(cwd, 'public', 'fonts'),
      path.join(cwd, 'dist', 'fonts'),
      path.join(appRoot, 'public', 'fonts'),
      path.join(appRoot, 'dist', 'fonts'),
    ]);
  });

  it('未设置 MEMORY_FONT_DIR 时直接从 cwd/public/fonts 开始', () => {
    const cwd = path.resolve('D:/app/work');
    const appRoot = path.resolve('D:/app/root');
    const dirs = resolveFontDirs({ env: {}, cwd, appRoot });
    expect(dirs[0]).toBe(path.join(cwd, 'public', 'fonts'));
    expect(dirs).not.toContain('');
  });

  it('相对路径的 MEMORY_FONT_DIR 会解析成绝对路径', () => {
    const cwd = path.resolve('D:/app/work');
    const dirs = resolveFontDirs({ env: { MEMORY_FONT_DIR: 'my-fonts' }, cwd, appRoot: cwd });
    expect(dirs[0]).toBe(path.resolve('my-fonts'));
    expect(path.isAbsolute(dirs[0])).toBe(true);
  });

  it('cwd 与 appRoot 相同时去掉重复目录', () => {
    const root = path.resolve('D:/app/root');
    const dirs = resolveFontDirs({ env: {}, cwd: root, appRoot: root });
    expect(dirs).toEqual([
      path.join(root, 'public', 'fonts'),
      path.join(root, 'dist', 'fonts'),
    ]);
  });

  it('Windows 下仅大小写不同的目录也视为重复', () => {
    if (process.platform !== 'win32') return;
    const dirs = resolveFontDirs({
      env: {},
      cwd: 'D:/App/Root',
      appRoot: 'd:/app/root',
    });
    expect(dirs).toHaveLength(2);
  });
});

describe('交付形态下读取字体文件', () => {
  it('只有 dist/fonts（没有 public）时也能找到中文字体', async () => {
    const appRoot = await makeTemp('memory-delivery-');
    const cwd = path.join(appRoot, 'unused-cwd');
    const serif = await touchFont(path.join(appRoot, 'dist', 'fonts'), 'NotoSerifSC-Regular.otf');
    const sans = await touchFont(path.join(appRoot, 'dist', 'fonts'), 'NotoSansSC-Regular.otf');

    const dirs = resolveFontDirs({ env: {}, cwd, appRoot });
    expect(findFontFile(dirs, 'NotoSerifSC-Regular.otf')).toBe(serif);
    expect(findFontFile(dirs, 'NotoSansSC-Regular.otf')).toBe(sans);
  });

  it('显式目录与 public、dist 同时存在时按顺序取第一个命中', async () => {
    const appRoot = await makeTemp('memory-font-order-');
    const explicit = await makeTemp('memory-font-explicit-');
    const explicitFile = await touchFont(explicit, 'NotoSerifSC-Regular.otf');
    await touchFont(path.join(appRoot, 'public', 'fonts'), 'NotoSerifSC-Regular.otf');
    await touchFont(path.join(appRoot, 'dist', 'fonts'), 'NotoSerifSC-Regular.otf');

    const dirs = resolveFontDirs({ env: { MEMORY_FONT_DIR: explicit }, cwd: appRoot, appRoot });
    expect(findFontFile(dirs, 'NotoSerifSC-Regular.otf')).toBe(explicitFile);
  });

  it('目录里的文件缺失时继续往后探测', async () => {
    const appRoot = await makeTemp('memory-font-skip-');
    const explicit = await makeTemp('memory-font-empty-');
    const distFile = await touchFont(path.join(appRoot, 'dist', 'fonts'), 'NotoSerifSC-Regular.otf');

    const dirs = resolveFontDirs({ env: { MEMORY_FONT_DIR: explicit }, cwd: appRoot, appRoot });
    expect(findFontFile(dirs, 'NotoSerifSC-Regular.otf')).toBe(distFile);
    expect(findFontFile(dirs, 'Missing.ttf')).toBeNull();
  });

  it('支持 ofl/xxx.ttf 这样的子路径', async () => {
    const appRoot = await makeTemp('memory-font-subdir-');
    const inter = await touchFont(path.join(appRoot, 'dist', 'fonts'), 'ofl/Inter.ttf');

    const dirs = resolveFontDirs({ env: {}, cwd: appRoot, appRoot });
    expect(findFontFile(dirs, 'ofl/Inter.ttf')).toBe(inter);
  });
});
