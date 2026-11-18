import type { ExhibitionItem } from './types.ts';

/**
 * 作品收藏。收藏的是「展厅 + 墙面 + 作品」的定位，同时存一份说明快照，
 * 这样作品被取下后收藏夹里仍能看到当时的名称与介绍。
 */
export interface FavoriteArtwork {
  id: string;
  hallId: string;
  hallName: string;
  wallId: string;
  wallName: string;
  itemId: string;
  photoId: string;
  title: string;
  artist: string;
  year: string;
  description: string;
  addedAt: string;
}

export const FAVORITES_STORAGE_KEY = 'memory.artwork-favorites';

export interface ArtworkMeta {
  title: string;
  artist: string;
  year: string;
  description: string;
}

export function favoriteId(hallId: string, wallId: string, itemId: string): string {
  return `${hallId}:${wallId}:${itemId}`;
}

/**
 * 作品说明的回退顺序：手填信息 > 展签 > 原文件名；缺失项用「—」占位，
 * 不凭空编造作者和年代。
 */
export function artworkMeta(
  item: Partial<Pick<ExhibitionItem, 'title' | 'artist' | 'year' | 'description' | 'label'>>,
  photoName?: string,
): ArtworkMeta {
  const pick = (value: string | undefined) => (typeof value === 'string' ? value.trim() : '');
  return {
    title: pick(item.title) || pick(item.label) || pick(photoName) || '未命名作品',
    artist: pick(item.artist) || '—',
    year: pick(item.year) || '—',
    description: pick(item.description) || '这件作品还没有写下说明。',
  };
}

export function isFavorite(list: FavoriteArtwork[], id: string): boolean {
  return list.some((entry) => entry.id === id);
}

/** 加入/取消收藏，返回新列表与本次是加入还是移除。 */
export function toggleFavorite(
  list: FavoriteArtwork[],
  entry: FavoriteArtwork,
): { list: FavoriteArtwork[]; added: boolean } {
  if (isFavorite(list, entry.id)) {
    return { list: list.filter((item) => item.id !== entry.id), added: false };
  }
  return { list: [entry, ...list], added: true };
}

export function removeFavorite(list: FavoriteArtwork[], id: string): FavoriteArtwork[] {
  return list.filter((entry) => entry.id !== id);
}

function parseList(raw: unknown): FavoriteArtwork[] {
  if (!Array.isArray(raw)) return [];
  const list: FavoriteArtwork[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const value = entry as Record<string, unknown>;
    if (
      typeof value.id !== 'string' ||
      typeof value.hallId !== 'string' ||
      typeof value.wallId !== 'string' ||
      typeof value.itemId !== 'string' ||
      typeof value.photoId !== 'string'
    ) {
      continue;
    }
    list.push({
      id: value.id,
      hallId: value.hallId,
      hallName: typeof value.hallName === 'string' ? value.hallName : '',
      wallId: value.wallId,
      wallName: typeof value.wallName === 'string' ? value.wallName : '',
      itemId: value.itemId,
      photoId: value.photoId,
      title: typeof value.title === 'string' ? value.title : '未命名作品',
      artist: typeof value.artist === 'string' ? value.artist : '—',
      year: typeof value.year === 'string' ? value.year : '—',
      description: typeof value.description === 'string' ? value.description : '',
      addedAt: typeof value.addedAt === 'string' ? value.addedAt : '',
    });
  }
  return list;
}

export function loadFavorites(): FavoriteArtwork[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
    return raw ? parseList(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

export function saveFavorites(list: FavoriteArtwork[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // 存储满了或被禁用时静默失败，收藏仍保存在当前会话状态里
  }
}
