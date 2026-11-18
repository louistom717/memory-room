import type { AlbumPage } from './albumLayout.ts';

/** 一摊（左右双页）上的两页；封面摊只有右侧一页。 */
export interface AlbumSpread {
  left: AlbumPage | null;
  right: AlbumPage | null;
}

/** 第 0 摊只有封面；之后每摊是左右两页。 */
export function spreadAt(pages: AlbumPage[], spread: number): AlbumSpread {
  if (pages.length === 0) return { left: null, right: null };
  if (spread <= 0) return { left: null, right: pages[0] };
  return { left: pages[spread * 2 - 1] ?? null, right: pages[spread * 2] ?? null };
}

/** 最后一摊的序号；页数不足时左页留空。 */
export function maxSpreadOf(pages: AlbumPage[]): number {
  return Math.max(0, Math.floor(pages.length / 2));
}
