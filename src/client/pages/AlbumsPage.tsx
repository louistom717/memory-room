import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../api.ts';
import { useApp } from '../state.ts';
import { albumSpineLook, OPEN_BOOK_DURATION, SHELF_HOVER_DELAY, spineCssVars } from '../../shared/albumSpine.ts';
import { BookOpening, type OpeningBookState } from '../components/BookOpening.tsx';
import type { Album } from '../../shared/types.ts';
import {
  DEFAULT_SHELF_LOOK,
  SHELF_STYLES,
  SHELF_STYLE_IDS,
  loadShelfLook,
  normalizeShelfLook,
  saveShelfLook,
  shelfCssVars,
  shelfTextureUrl,
} from '../../shared/shelf.ts';
import type { ShelfLook } from '../../shared/shelf.ts';
import '../styles/albums.css';

function localShelfLook(): ShelfLook {
  if (typeof window === 'undefined') return DEFAULT_SHELF_LOOK;
  return loadShelfLook(window.localStorage);
}

export default function AlbumsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast, openDrawer } = useApp();
  const albumsQuery = useQuery({ queryKey: ['albums'], queryFn: api.albums });
  // 书架外观只存在本机，切换它不改任何影集数据
  const [look, setLook] = useState<ShelfLook>(localShelfLook);
  // 鼠标停留 100ms 才抽出；快速划过一排时只有最终停留的书会动
  const [pulledId, setPulledId] = useState<string | null>(null);
  const pullTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [opening, setOpening] = useState<OpeningBookState | null>(null);
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPointerType = useRef<string>('mouse');
  // 触屏第一下只抽出，第二下才进入阅读
  const touchArmed = useRef<string | null>(null);

  const clearPullTimer = () => {
    if (pullTimer.current) {
      clearTimeout(pullTimer.current);
      pullTimer.current = null;
    }
  };

  const schedulePull = (id: string, delay = SHELF_HOVER_DELAY) => {
    clearPullTimer();
    if (delay <= 0) {
      setPulledId(id);
      return;
    }
    pullTimer.current = setTimeout(() => {
      pullTimer.current = null;
      setPulledId(id);
    }, delay);
  };

  const releasePull = (id: string) => {
    clearPullTimer();
    setPulledId((prev) => (prev === id ? null : prev));
  };

  useEffect(() => clearPullTimer, []);

  /** 单击书脊：600ms 开书转场后直接进入阅读；触屏需要先抽出再点一次。 */
  const openBook = (event: MouseEvent<HTMLButtonElement>, album: Album, look: ReturnType<typeof albumSpineLook>) => {
    if (lastPointerType.current === 'touch' && touchArmed.current !== album.id) {
      touchArmed.current = album.id;
      schedulePull(album.id, 0);
      return;
    }
    const reduced =
      typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      navigate(`/albums/${album.id}`);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    clearPullTimer();
    setOpening({
      look,
      rect: { top: rect.top, left: rect.left, width: rect.width, height: rect.height },
      key: `${album.id}-${Date.now()}`,
    });
    openTimer.current = setTimeout(() => {
      openTimer.current = null;
      touchArmed.current = null;
      navigate(`/albums/${album.id}`);
      setOpening(null);
    }, OPEN_BOOK_DURATION);
  };

  useEffect(
    () => () => {
      if (openTimer.current) clearTimeout(openTimer.current);
    },
    [],
  );

  const commitLook = (updater: (prev: ShelfLook) => ShelfLook) => {
    setLook((prev) => {
      const next = normalizeShelfLook(updater(prev));
      saveShelfLook(typeof window === 'undefined' ? null : window.localStorage, next);
      return next;
    });
  };

  const pickTexture = (slot: 'wood' | 'wall') => {
    openDrawer({
      mode: 'select',
      multiple: false,
      title: slot === 'wood' ? '选一张照片作为木纹贴图' : '选一张照片作为墙面肌理',
      sourceModule: 'album',
      onConfirm: (photos) => {
        const photo = photos[0];
        if (!photo) return;
        commitLook((prev) => ({ ...prev, textures: { ...prev.textures, [slot]: photo.id } }));
        toast(slot === 'wood' ? '木纹贴图已换上' : '墙面肌理已换上');
      },
    });
  };

  const clearTextures = () => commitLook((prev) => ({ ...prev, textures: {} }));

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

        <section className="shelf-look" aria-label="书架外观">
          <div className="shelf-look-head">
            <div>
              <p className="eyebrow">书架外观</p>
              <p className="muted small">只改展示方式，不影响影集内容与书架数据。</p>
            </div>
            <div className="shelf-textures">
              {(['wood', 'wall'] as const).map((slot) => (
                <button
                  key={slot}
                  className={`shelf-texture ${look.textures[slot] ? 'has-texture' : ''}`}
                  onClick={() => pickTexture(slot)}
                >
                  {look.textures[slot] ? (
                    <img src={shelfTextureUrl(look.textures[slot]!)} alt="" />
                  ) : (
                    <span className="shelf-texture-swatch" />
                  )}
                  {slot === 'wood' ? '木纹' : '墙面肌理'} · {look.textures[slot] ? '已导入' : '素色占位'}
                </button>
              ))}
              {look.textures.wood || look.textures.wall ? (
                <button className="btn text small" onClick={clearTextures}>
                  清除贴图
                </button>
              ) : null}
            </div>
          </div>
          <div className="shelf-look-chips">
            {SHELF_STYLE_IDS.map((styleId) => (
              <button
                key={styleId}
                className={`chip ${look.style === styleId ? 'active' : ''}`}
                title={SHELF_STYLES[styleId].description}
                onClick={() => commitLook((prev) => ({ ...prev, style: styleId }))}
              >
                {SHELF_STYLES[styleId].label}
              </button>
            ))}
          </div>
        </section>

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
          <div className={`shelf style-${look.style}`} style={shelfCssVars(look)}>
            <div className="shelf-row" aria-label="书架上的影集">
              {albums.map((album, index) => {
                const spine = albumSpineLook(album, index);
                return (
                  <div
                    className={`shelf-book ${pulledId === album.id ? 'is-pulled' : ''}`}
                    key={album.id}
                    style={spineCssVars(spine)}
                  >
                    <button
                      className="book-spine"
                      onClick={(event) => openBook(event, album, spine)}
                      onPointerEnter={(event) => {
                        lastPointerType.current = event.pointerType;
                        if (event.pointerType !== 'touch') schedulePull(album.id);
                      }}
                      onPointerLeave={() => {
                        touchArmed.current = null;
                        releasePull(album.id);
                      }}
                      onPointerDown={(event) => {
                        lastPointerType.current = event.pointerType;
                        if (event.pointerType === 'touch') schedulePull(album.id, 0);
                      }}
                      title={`${spine.title} · ${album.photoIds.length} 张照片`}
                      aria-label={`打开影集《${spine.title}》`}
                    >
                      <span className="book-spine-title">{spine.title}</span>
                      {spine.lines.length > 0 ? (
                        <span className="book-spine-meta">
                          {spine.lines.map((line) => (
                            <span
                              key={line.id}
                              style={{
                                fontFamily:
                                  (line.fontFamily ?? spine.fontFamily) === 'serif'
                                    ? 'var(--serif)'
                                    : 'var(--sans)',
                              }}
                            >
                              {line.text}
                            </span>
                          ))}
                        </span>
                      ) : null}
                      <span className="book-spine-rule" aria-hidden="true" />
                    </button>
                    <span className="book-shelf-shadow" aria-hidden="true" />
                    <div className="book-actions">
                      <button className="btn text small" onClick={() => navigate(`/albums/${album.id}/edit`)}>
                        编辑
                      </button>
                      <button className="btn text small" onClick={() => void remove(album.id, album.title)}>
                        删除
                      </button>
                    </div>
                  </div>
                );
              })}
              <span className="shelf-bookend" aria-hidden="true" />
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
      {opening && <BookOpening key={opening.key} state={opening} />}
    </div>
  );
}
