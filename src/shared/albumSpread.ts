import type { AlbumPage } from './albumLayout.ts';
import type { TurnDirection } from './readerGesture.ts';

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

/**
 * 翻页动画期间底层摊开的内容。
 *
 * 起翻的一侧保持原页锁定，直到翻起的书页落地才切换；
 * 被翻开的另一侧提前铺好目标页，落地瞬间不需要再换内容，避免闪烁。
 */
export function spreadDuringTurn(
  pages: AlbumPage[],
  from: number,
  dir: TurnDirection,
): AlbumSpread {
  const base = spreadAt(pages, from);
  const target = spreadAt(pages, dir === 'next' ? from + 1 : from - 1);
  return dir === 'next'
    ? { left: base.left, right: target.right }
    : { left: target.left, right: base.right };
}
