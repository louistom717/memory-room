import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../api.ts';
import { useApp } from '../state.ts';
import { formatShortDate } from '../lib/format.ts';
import { STYLE_PRESETS, normalizePageRatio, type AlbumTextBlock } from '../../shared/albumLayout.ts';
import { normalizeCoverPreset } from '../../shared/coverPresets.ts';
import { resolveCoverRegionColors } from '../../shared/albumModel.ts';
import AlbumCover from '../components/AlbumCover.tsx';
import type { Album } from '../../shared/types.ts';
import '../styles/albums.css';

const SHELF_THEME_KEY = 'memory-room.shelf-theme';

/** 书架配色：只改隔板与卡片阴影的冷暖，不引入拟物陈列。 */
const SHELF_THEMES = [
  { id: 'theme-linen', label: '亚麻' },
  { id: 'theme-slate', label: '雾蓝' },
  { id: 'theme-olive', label: '橄榄' },
  { id: 'theme-walnut', label: '胡桃' },
] as const;

type ShelfTheme = (typeof SHELF_THEMES)[number]['id'];

function readShelfTheme(): ShelfTheme {
  try {
    const saved = window.localStorage.getItem(SHELF_THEME_KEY);
    if (SHELF_THEMES.some((theme) => theme.id === saved)) return saved as ShelfTheme;
  } catch {
    // 隐私模式下不可用 localStorage 时退回默认配色
  }
  return 'theme-linen';
}

/** 书架直接渲染封面版式：使用用户排好的封面文字，而不是原始照片缩略图。 */
function coverTextBlocks(album: Album): AlbumTextBlock[] | undefined {
  const cover = album.layout?.[0];
  if (!cover) return undefined;
  const blocks = cover.elements
    .filter((element) => element.kind === 'text' && typeof element.text === 'string')
    .map<AlbumTextBlock>((element) => ({
      id: element.id,
      x: element.x,
      y: element.y,
      w: element.w,
      h: element.h,
      text: element.text ?? '',
      role: element.role ?? 'body',
      color: element.color,
      fontSize: element.fontSize,
      fontFamily: element.fontFamily,
    }));
  return blocks.length > 0 ? blocks : undefined;
}

export default function AlbumsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useApp();
  const albumsQuery = useQuery({ queryKey: ['albums'], queryFn: api.albums });
  const [shelfTheme, setShelfTheme] = useState<ShelfTheme>(readShelfTheme);

  const albums = useMemo(
    () => [...(albumsQuery.data ?? [])].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [albumsQuery.data],
  );

  const chooseTheme = (theme: ShelfTheme) => {
    setShelfTheme(theme);
    try {
      window.localStorage.setItem(SHELF_THEME_KEY, theme);
    } catch {
      // 存不下也不影响当前会话的显示
    }
  };

  const remove = async (id: string, title: string) => {
    if (!window.confirm(`删除《${title}》？只删这本册子，照片都会保留。`)) return;
    try {
      await api.deleteAlbum(id);
      await queryClient.invalidateQueries();
      toast('影集已删除，照片都还在');
    } catch (err) {
      toast((err as ApiError).message, 'error');
    }
  };

  return (
    <div className="page albums-page">
      <div className="page-inner albums-inner">
        <header className="albums-head">
          <div>
            <p className="eyebrow">影集</p>
            <h1>书架</h1>
            <p className="muted albums-sub">
              {albums.length > 0 ? `${albums.length} 本册子，按最近修改排列` : '把一段时间的照片，装订成册'}
            </p>
          </div>
          <div className="albums-head-actions">
            <div className="shelf-themes" role="group" aria-label="书架配色">
              {SHELF_THEMES.map((theme) => (
                <button
                  key={theme.id}
                  className={`shelf-theme-dot ${theme.id} ${shelfTheme === theme.id ? 'active' : ''}`}
                  title={`书架配色 · ${theme.label}`}
                  aria-label={`书架配色 ${theme.label}`}
                  aria-pressed={shelfTheme === theme.id}
                  onClick={() => chooseTheme(theme.id)}
                />
              ))}
            </div>
            <Link to="/albums/new" className="btn">
              新建影集
            </Link>
          </div>
        </header>

        {albumsQuery.isLoading ? (
          <div className="center-note">
            <span className="spinner" />
          </div>
        ) : albums.length === 0 ? (
          <div className="albums-empty">
            <div className="empty-shelf" />
            <p>还没有影集。</p>
            <Link to="/albums/new" className="btn">
              新建第一本
            </Link>
          </div>
        ) : (
          <div className={`shelf ${shelfTheme}`}>
            <div className="shelf-row">
              {albums.map((album) => (
                <div className={`album-slot ratio-${normalizePageRatio(album.pageRatio)}`} key={album.id}>
                  <button
                    className={`album-cover style-${album.stylePreset} ratio-${normalizePageRatio(album.pageRatio)}`}
                    onClick={() => navigate(`/albums/${album.id}`)}
                    title={album.title}
                  >
                    <AlbumCover
                      preset={normalizeCoverPreset(album.coverPreset)}
                      title={album.title}
                      photoId={album.coverPhotoId ?? album.photoIds[0] ?? null}
                      photoCount={album.photoIds.length}
                      textBlocks={coverTextBlocks(album)}
                      photoSize="640"
                      themeColors={resolveCoverRegionColors(album)}
                      typography={album.typography}
                      className="shelf-cover-art"
                    />
                    <span className="album-spine" />
                  </button>
                  <div className="album-caption">
                    <h3>{album.title}</h3>
                    <p className="muted small">
                      {album.photoIds.length} 张 · {STYLE_PRESETS[album.stylePreset].label} ·{' '}
                      {formatShortDate(album.updatedAt)}
                    </p>
                    <div className="album-actions">
                      <button className="btn text small" onClick={() => navigate(`/albums/${album.id}/edit`)}>
                        编辑
                      </button>
                      <button className="btn text small" onClick={() => void remove(album.id, album.title)}>
                        删除
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="shelf-board" />
          </div>
        )}

        <footer className="albums-foot">
          <Link to="/" className="btn text small">
            回首页
          </Link>
        </footer>
      </div>
    </div>
  );
}
