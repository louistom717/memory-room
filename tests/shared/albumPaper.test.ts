import { describe, expect, it } from 'vitest';
import { COVER_PAPER, coverPaper } from '../../src/shared/coverPresets.ts';
import { normalizeAlbumPaper, resolveAlbumPaper } from '../../src/shared/albumModel.ts';

const HEX = /^#[0-9a-f]{6}$/i;

describe('内页纸张：默认跟随封面预设，也可单独覆盖', () => {
  it('五套封面预设都给出可用的底色与墨色', () => {
    for (const [preset, paper] of Object.entries(COVER_PAPER)) {
      expect(paper.background, preset).toMatch(HEX);
      expect(paper.ink, preset).toMatch(HEX);
      expect(paper.background).not.toBe(paper.ink);
    }
    // 每套预设的纸色都不同，切换封面时内页气质确实会变化
    const backgrounds = Object.values(COVER_PAPER).map((paper) => paper.background);
    expect(new Set(backgrounds).size).toBe(backgrounds.length);
  });

  it('没有覆盖时解析结果就是封面预设的纸色', () => {
    expect(resolveAlbumPaper({ paper: null, coverPreset: 'academic' })).toEqual(COVER_PAPER.academic);
    expect(resolveAlbumPaper({ paper: undefined, coverPreset: 'minimal' })).toEqual(COVER_PAPER.minimal);
    expect(coverPaper('unknown-preset')).toEqual(COVER_PAPER.travel);
  });

  it('用户覆盖优先于封面预设', () => {
    const override = { background: '#fbf7ef', ink: '#333333' };
    expect(resolveAlbumPaper({ paper: override, coverPreset: 'bw' })).toEqual(override);
  });

  it('非法颜色退回跟随封面，避免把脏数据写进纸张', () => {
    expect(normalizeAlbumPaper({ background: 'cream', ink: '#222222' })).toBeNull();
    expect(normalizeAlbumPaper({ background: '#ffffff' })).toBeNull();
    expect(normalizeAlbumPaper('nope')).toBeNull();
    expect(normalizeAlbumPaper({ background: '#FBFAF5', ink: '#1B1B1B' })).toEqual({
      background: '#fbfaf5',
      ink: '#1b1b1b',
    });
  });
});
