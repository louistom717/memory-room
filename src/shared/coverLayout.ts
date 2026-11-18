import type { AlbumLayoutElement } from './types.ts';
import { normalizeCoverPreset } from './coverPresets.ts';

/**
 * 每套封面版式默认铺好的文字框。
 * 刊名（role=title）跟随影集书名；其余都是可编辑、可删除的普通文本框。
 */
export function defaultCoverBlocks(preset: unknown, title: string): AlbumLayoutElement[] {
  const name = title.trim() || '未命名影集';
  const id = normalizeCoverPreset(preset);
  const titleBlock = (box: Omit<AlbumLayoutElement, 'id' | 'kind' | 'role' | 'text'>): AlbumLayoutElement => ({
    id: 'cover-title',
    kind: 'text',
    role: 'title',
    text: name,
    ...box,
  });
  const body = (
    key: string,
    text: string,
    box: Omit<AlbumLayoutElement, 'id' | 'kind' | 'role' | 'text'>,
  ): AlbumLayoutElement => ({ id: key, kind: 'text', role: 'body', text, ...box });

  switch (id) {
    case 'minimal':
      return [
        titleBlock({
          x: 0.06,
          y: 0.07,
          w: 0.54,
          h: 0.07,
          fontFamily: 'serif',
          fontSize: 5.4,
          color: '#2c2a27',
        }),
        body('cover-kicker', 'PHOTOGRAPHS', {
          x: 0.06,
          y: 0.15,
          w: 0.4,
          h: 0.03,
          fontFamily: 'sans',
          fontSize: 1.7,
          color: '#6a655d',
        }),
        body('cover-meta', '影像记录', {
          x: 0.06,
          y: 0.9,
          w: 0.4,
          h: 0.04,
          fontFamily: 'sans',
          fontSize: 1.6,
          color: '#6a655d',
        }),
        body('cover-credit', '摄影 · 你', {
          x: 0.58,
          y: 0.9,
          w: 0.36,
          h: 0.04,
          fontFamily: 'sans',
          fontSize: 1.6,
          color: '#4d4943',
        }),
      ];
    case 'lifestyle':
      return [
        titleBlock({
          x: 0.06,
          y: 0.06,
          w: 0.7,
          h: 0.1,
          fontFamily: 'sans',
          fontSize: 8.6,
          color: '#2a2622',
        }),
        body('cover-kicker', 'LIVING & STYLE', {
          x: 0.06,
          y: 0.17,
          w: 0.5,
          h: 0.035,
          fontFamily: 'sans',
          fontSize: 1.9,
          color: '#565049',
        }),
        body('cover-theme', '日常生活 · 本期主题', {
          x: 0.06,
          y: 0.79,
          w: 0.88,
          h: 0.09,
          fontFamily: 'sans',
          fontSize: 5.2,
          color: '#f7f2e9',
        }),
        body('cover-meta', '本期影像记录', {
          x: 0.06,
          y: 0.9,
          w: 0.5,
          h: 0.05,
          fontFamily: 'sans',
          fontSize: 1.9,
          color: '#f7f2e9',
        }),
      ];
    case 'bw':
      return [
        titleBlock({
          x: 0.08,
          y: 0.05,
          w: 0.84,
          h: 0.1,
          fontFamily: 'sans',
          fontSize: 9,
          color: '#ffffff',
        }),
        body('cover-kicker', 'BLACK & WHITE', {
          x: 0.08,
          y: 0.16,
          w: 0.4,
          h: 0.035,
          fontFamily: 'sans',
          fontSize: 1.8,
          color: '#dedede',
        }),
        body('cover-theme', '人文纪实 · 主题', {
          x: 0.1,
          y: 0.8,
          w: 0.8,
          h: 0.08,
          fontFamily: 'serif',
          fontSize: 5.6,
          color: '#ffffff',
        }),
        body('cover-meta', '本期', {
          x: 0.8,
          y: 0.86,
          w: 0.14,
          h: 0.05,
          fontFamily: 'sans',
          fontSize: 1.7,
          color: '#d8d8d8',
        }),
      ];
    case 'academic':
      return [
        titleBlock({
          x: 0.1,
          y: 0.16,
          w: 0.8,
          h: 0.12,
          fontFamily: 'serif',
          fontSize: 7.2,
          color: '#f4efe4',
        }),
        body('cover-kicker', 'HUMANITIES', {
          x: 0.1,
          y: 0.31,
          w: 0.6,
          h: 0.035,
          fontFamily: 'sans',
          fontSize: 1.9,
          color: '#ded5c4',
        }),
        body('cover-theme', '作者 · 著', {
          x: 0.1,
          y: 0.68,
          w: 0.8,
          h: 0.07,
          fontFamily: 'serif',
          fontSize: 2.8,
          color: '#f0eadc',
        }),
        body('cover-meta', 'MEMORY 学术 · 出品', {
          x: 0.1,
          y: 0.83,
          w: 0.8,
          h: 0.05,
          fontFamily: 'sans',
          fontSize: 1.6,
          color: '#cfc6b4',
        }),
      ];
    case 'travel':
    default:
      return [
        titleBlock({
          x: 0.06,
          y: 0.05,
          w: 0.88,
          h: 0.1,
          fontFamily: 'serif',
          fontSize: 10,
          color: '#ffffff',
        }),
        body('cover-kicker', 'TRAVEL & PLACES', {
          x: 0.06,
          y: 0.16,
          w: 0.5,
          h: 0.035,
          fontFamily: 'sans',
          fontSize: 2,
          color: '#f4ede0',
        }),
        body('cover-theme', '本期主题 · 旅途中的风景', {
          x: 0.06,
          y: 0.63,
          w: 0.86,
          h: 0.11,
          fontFamily: 'serif',
          fontSize: 6.6,
          color: '#ffffff',
        }),
        body('cover-meta', '本期影像记录', {
          x: 0.56,
          y: 0.9,
          w: 0.38,
          h: 0.05,
          fontFamily: 'sans',
          fontSize: 1.9,
          color: '#f4ede0',
        }),
      ];
  }
}
