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
    // 蓝调时刻：浅蓝极简，左下大号粗体书名，顶部小字刊头
    case 'minimal':
      return [
        body('cover-kicker', 'PHOTOGRAPHS', {
          x: 0.07,
          y: 0.06,
          w: 0.5,
          h: 0.03,
          fontFamily: 'sans',
          fontSize: 1.7,
          color: '#4c6c86',
        }),
        titleBlock({
          x: 0.07,
          y: 0.72,
          w: 0.86,
          h: 0.14,
          fontFamily: 'sans',
          fontSize: 10.6,
          color: '#27465f',
        }),
        body('cover-theme', '城市 · 黄昏 · 日常', {
          x: 0.07,
          y: 0.87,
          w: 0.6,
          h: 0.04,
          fontFamily: 'sans',
          fontSize: 2.4,
          color: '#3d5d78',
        }),
        body('cover-meta', '影像记录', {
          x: 0.7,
          y: 0.06,
          w: 0.24,
          h: 0.03,
          fontFamily: 'sans',
          fontSize: 1.5,
          color: '#5a7791',
        }),
      ];
    // 旅行日记：暖橙刊头带，粗体书名，底部印章式说明
    case 'lifestyle':
      return [
        titleBlock({
          x: 0.07,
          y: 0.08,
          w: 0.86,
          h: 0.15,
          fontFamily: 'sans',
          fontSize: 10.2,
          color: '#3a2a20',
        }),
        body('cover-kicker', 'TRAVEL DIARY', {
          x: 0.07,
          y: 0.24,
          w: 0.6,
          h: 0.035,
          fontFamily: 'sans',
          fontSize: 2,
          color: '#8a4f2c',
        }),
        body('cover-theme', '公路 · 沿途 · 手记', {
          x: 0.07,
          y: 0.82,
          w: 0.7,
          h: 0.06,
          fontFamily: 'sans',
          fontSize: 4.4,
          color: '#3a2a20',
        }),
        body('cover-meta', '本期影像记录', {
          x: 0.72,
          y: 0.9,
          w: 0.22,
          h: 0.035,
          fontFamily: 'sans',
          fontSize: 1.5,
          color: '#8a4f2c',
        }),
      ];
    // 黑白之间：黑白建筑，顶部超大粗体无衬线
    case 'bw':
      return [
        titleBlock({
          x: 0.07,
          y: 0.06,
          w: 0.86,
          h: 0.13,
          fontFamily: 'sans',
          fontSize: 10.4,
          color: '#ffffff',
        }),
        body('cover-kicker', 'MONO CHROME', {
          x: 0.07,
          y: 0.2,
          w: 0.5,
          h: 0.035,
          fontFamily: 'sans',
          fontSize: 2,
          color: '#e2e2e2',
        }),
        body('cover-theme', '黑白之间 · 城市几何', {
          x: 0.07,
          y: 0.8,
          w: 0.8,
          h: 0.07,
          fontFamily: 'sans',
          fontSize: 4.6,
          color: '#ffffff',
        }),
        body('cover-meta', '本期', {
          x: 0.8,
          y: 0.87,
          w: 0.14,
          h: 0.04,
          fontFamily: 'sans',
          fontSize: 1.6,
          color: '#d8d8d8',
        }),
      ];
    // 深海笔记：深海照片，低位衬线书名与期号
    case 'academic':
      return [
        body('cover-kicker', 'DEEP SEA NOTES', {
          x: 0.09,
          y: 0.08,
          w: 0.6,
          h: 0.035,
          fontFamily: 'sans',
          fontSize: 1.8,
          color: '#c6d5e2',
        }),
        titleBlock({
          x: 0.09,
          y: 0.62,
          w: 0.82,
          h: 0.13,
          fontFamily: 'serif',
          fontSize: 8.6,
          color: '#f2f6f9',
        }),
        body('cover-theme', '深海 · 潜水 · 笔记', {
          x: 0.09,
          y: 0.77,
          w: 0.7,
          h: 0.05,
          fontFamily: 'sans',
          fontSize: 2.6,
          color: '#cfdce7',
        }),
        body('cover-meta', 'MEMORY 影像 · 出品', {
          x: 0.09,
          y: 0.88,
          w: 0.7,
          h: 0.035,
          fontFamily: 'sans',
          fontSize: 1.5,
          color: '#a9bccb',
        }),
      ];
    // 山野来信：奶油纸、森林绿衬线，顶部刊头 + 底部大字
    case 'travel':
    default:
      return [
        body('cover-kicker', 'LETTERS FROM THE MOUNTAINS', {
          x: 0.07,
          y: 0.06,
          w: 0.72,
          h: 0.03,
          fontFamily: 'sans',
          fontSize: 1.6,
          color: '#4b5a45',
        }),
        titleBlock({
          x: 0.07,
          y: 0.1,
          w: 0.86,
          h: 0.12,
          fontFamily: 'serif',
          fontSize: 9.4,
          color: '#2c3a2c',
        }),
        body('cover-theme', '山野来信 · 旅途中的风景', {
          x: 0.07,
          y: 0.74,
          w: 0.82,
          h: 0.07,
          fontFamily: 'serif',
          fontSize: 4.6,
          color: '#2c3a2c',
        }),
        body('cover-meta', '本期影像记录', {
          x: 0.07,
          y: 0.88,
          w: 0.4,
          h: 0.035,
          fontFamily: 'sans',
          fontSize: 1.5,
          color: '#4b5a45',
        }),
      ];
  }
}
