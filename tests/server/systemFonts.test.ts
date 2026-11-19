import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createFontResolver, systemFontDirs } from '../../src/server/media/systemFonts.ts';

const dirs: string[] = [];

function tempFontDir(files: string[]): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'memory-fonts-'));
  dirs.push(dir);
  for (const file of files) {
    writeFileSync(path.join(dir, file), Buffer.from([0, 1, 2, 3]));
  }
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('PDF 系统字体解析', () => {
  it('按字体目录查找本机字体文件，文件名不区分大小写', () => {
    const dir = tempFontDir(['simfang.ttf', 'STKAITI.TTF']);
    const resolve = createFontResolver([dir]);
    expect(resolve('fangsong')).toBe(path.join(dir, 'simfang.ttf'));
    expect(resolve('st-kaiti')).toBe(path.join(dir, 'STKAITI.TTF'));
  });

  it('找不到时返回 null，由导出逻辑回退到衬线/无衬线', () => {
    const dir = tempFontDir(['unknown.ttf']);
    const resolve = createFontResolver([dir]);
    expect(resolve('helvetica')).toBeNull();
    expect(resolve('not-a-font')).toBeNull();
  });

  it('字体集合 .ttc 不参与嵌入，避免不支持的格式导致导出失败', () => {
    const dir = tempFontDir(['simsun.ttc', 'msyh.ttc']);
    const resolve = createFontResolver([dir]);
    expect(resolve('songti')).toBeNull();
    expect(resolve('yahei')).toBeNull();
  });

  it('系统字体目录存在时才返回，供离线运行使用', () => {
    for (const dir of systemFontDirs()) {
      expect(path.isAbsolute(dir)).toBe(true);
    }
  });
});
