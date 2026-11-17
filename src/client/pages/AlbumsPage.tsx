import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../api.ts';
import { useApp } from '../state.ts';
import { formatShortDate } from '../lib/format.ts';
import { STYLE_PRESETS } from '../../shared/albumLayout.ts';
import '../styles/albums.css';

export default function AlbumsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useApp();
  const albumsQuery = useQuery({ queryKey: ['albums'], queryFn: api.albums });

  const albums = useMemo(
    () => [...(albumsQuery.data ?? [])].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [albumsQuery.data],
  );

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
          <Link to="/albums/new" className="btn">
            新建影集
          </Link>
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
          <div className="shelf">
            <div className="shelf-row">
              {albums.map((album) => (
                <div className="album-slot" key={album.id}>
                  <button
                    className={`album-cover style-${album.stylePreset}`}
                    onClick={() => navigate(`/albums/${album.id}`)}
                    title={album.title}
                  >
                    {album.coverPhotoId ? (
                      <img src={`/media/thumb/${album.coverPhotoId}/640`} alt={album.title} />
                    ) : (
                      <span className="album-blank">{album.title.slice(0, 1)}</span>
                    )}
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
