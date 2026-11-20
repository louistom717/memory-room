import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const wallPage = readFileSync(new URL('../../src/client/pages/WallPage.tsx', import.meta.url), 'utf8');

describe('随心贴便签字体与影集一致', () => {
  it('复用 FontPicker 与内置字体清单，可以选择字体并加粗', () => {
    expect(wallPage).toMatch(/import FontPicker from '\.\.\/components\/FontPicker\.tsx'/);
    expect(wallPage).toMatch(/import \{ fontStack \} from '\.\.\/\.\.\/shared\/fonts\.ts'/);
    expect(wallPage).toMatch(/<FontPicker\s+value=\{selectedNote\.fontFamily \?\? 'serif'\}/);
    expect(wallPage).toMatch(/加粗/);
  });

  it('墙上便签、右侧编辑框使用同一字体，并随保存写进随笔', () => {
    expect(wallPage).toMatch(/fontFamily: note\?\.fontFamily \? fontStack\(note\.fontFamily\)/);
    expect(wallPage).toMatch(/fontWeight: note\?\.bold \? 700 : undefined/);
    expect(wallPage).toMatch(/fontFamily: fontStack\(selectedNote\.fontFamily \?\? 'serif'\)/);
    expect(wallPage).toMatch(/fontWeight: selectedNote\.bold \? 700 : undefined/);
    expect(wallPage).toMatch(/fontFamily: note\.fontFamily \?\? null/);
    expect(wallPage).toMatch(/bold: Boolean\(note\.bold\)/);
  });
});
