import { describe, expect, it } from 'vitest';
import { COVER_BACKGROUND, COVER_PAPER, coverPaper } from '../../src/shared/coverPresets.ts';
import {
  normalizeAlbumCoverColor,
  normalizeAlbumPaper,
  normalizeAlbumRecord,
  resolveAlbumPaper,
  resolveCoverTone,
} from '../../src/shared/albumModel.ts';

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

describe('封面主题色：覆盖版式底色', () => {
  it('未设置时跟随版式默认底色', () => {
    for (const preset of Object.keys(COVER_BACKGROUND)) {
      expect(resolveCoverTone({ coverPreset: preset as keyof typeof COVER_BACKGROUND })).toBe(
        COVER_BACKGROUND[preset as keyof typeof COVER_BACKGROUND],
      );
    }
    expect(resolveCoverTone({ coverPreset: 'academic', coverColor: null })).toBe('#16283a');
  });

  it('设置后使用用户颜色，并与版式无关', () => {
    expect(resolveCoverTone({ coverPreset: 'travel', coverColor: '#3A4B5C' })).toBe('#3a4b5c');
    expect(resolveCoverTone({ coverPreset: 'bw', coverColor: '#f2ead9' })).toBe('#f2ead9');
    expect(normalizeAlbumCoverColor('#AABBCC')).toBe('#aabbcc');
    expect(normalizeAlbumCoverColor('teal')).toBeNull();
  });

  it('影集读写会保留主题色', () => {
    const album = normalizeAlbumRecord({
      id: 'a1',
      title: '主题色测试',
      photoIds: ['p1'],
      coverPreset: 'academic',
      coverColor: '#445566',
    });
    expect(album.coverColor).toBe('#445566');
    const legacy = normalizeAlbumRecord({ id: 'a2', title: '旧影集', photoIds: ['p1'] });
    expect(legacy.coverColor).toBeNull();
    expect(resolveCoverTone(legacy)).toBe(COVER_BACKGROUND.travel);
  });
});
