import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  DragEvent as ReactDragEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, thumbUrl } from '../api.ts';
import { useApp } from '../state.ts';
import {
  FRAME_PRESETS,
  FRAME_STYLES,
  ITEM_MAX_SCALE,
  ITEM_MIN_SCALE,
  clampScale,
  clickedInsideWork,
  nextPlacement,
  sortForDisplay,
  topZ,
  wallPointFromClient,
} from '../../shared/exhibition.ts';
import type { ExhibitionItem, FrameStyle, Photo } from '../../shared/types.ts';
import '../styles/exhibition.css';

type Mode = 'card' | 'edit' | 'visit';

const SCALE_STEP = 0.02;
/** 墙面固定 16:9，作品按照片比例换算成宽高，避免竖图被墙裁掉下半截。 */
const WALL_ASPECT = 16 / 9;
const WALL_MAX_HEIGHT = 0.86;

function displayBox(scale: number, aspect: number): { width: number; height: number } {
  const height = scale / aspect / WALL_ASPECT;
  if (height <= WALL_MAX_HEIGHT) return { width: scale, height };
  return { width: scale * (WALL_MAX_HEIGHT / height), height: WALL_MAX_HEIGHT };
}

function frameBorder(frame: FrameStyle, scale: number): number {
  if (frame === 'none') return 0;
  const base = frame === 'wood' ? 30 : 24;
  return Math.max(3, Math.round(scale * base));
}

function WorkView({
  item,
  photo,
  selected,
  interactive,
  onPointerDown,
  onOpen,
}: {
  item: ExhibitionItem;
  photo: Photo | undefined;
  selected: boolean;
  interactive: boolean;
  onPointerDown?: (event: ReactPointerEvent<HTMLElement>) => void;
  onOpen?: () => void;
}) {
  const aspect = photo && photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 4 / 3;
  const border = frameBorder(item.frame, item.scale);
  const box = displayBox(item.scale, aspect);
  return (
    <figure
      className={`ex-work frame-${item.frame} ${selected ? 'is-selected' : ''} ${interactive ? 'is-interactive' : ''}`}
      style={{
        left: `${item.x * 100}%`,
        top: `${item.y * 100}%`,
        width: `${box.width * 100}%`,
        height: `${box.height * 100}%`,
        zIndex: item.z,
      }}
      onPointerDown={onPointerDown}
      onClick={(event) => {
        if (!interactive) return;
        // 编辑模式下点选作品不能让点击继续冒泡到墙面，否则会立刻取消选中、信息栏变空。
        event.stopPropagation();
        if (onOpen) onOpen();
      }}
    >
      <div className="ex-work-frame" style={{ borderWidth: border }}>
        {photo ? (
          <img src={thumbUrl(photo, '640')} alt={photo.originalName} draggable={false} />
        ) : (
          <span className="ex-work-missing">照片已取下</span>
        )}
      </div>
      {item.label ? <figcaption>{item.label}</figcaption> : null}
      {selected ? <span className="ex-work-grip" aria-hidden="true" /> : null}
    </figure>
  );
}

export default function ExhibitionPage() {
  const { toast, openDrawer } = useApp();
  const queryClient = useQueryClient();
  const exhibitionQuery = useQuery({ queryKey: ['exhibition'], queryFn: api.exhibition });
  const stripQuery = useQuery({
    queryKey: ['photos', 'exhibition-strip'],
    queryFn: () => api.photos(0, 60),
  });

  const [mode, setMode] = useState<Mode>('card');
  const [items, setItems] = useState<ExhibitionItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [spotlightId, setSpotlightId] = useState<string | null>(null);
  const [pendingPhotoId, setPendingPhotoId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [entering, setEntering] = useState(false);

  const exhibition = exhibitionQuery.data;
  const wallRef = useRef<HTMLDivElement>(null);
  const itemsRef = useRef<ExhibitionItem[]>([]);
  const pendingRef = useRef<ExhibitionItem[] | null>(null);
  const saveTimer = useRef<number | null>(null);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    if (!exhibition) return;
    setItems(exhibition.items);
    itemsRef.current = exhibition.items;
  }, [exhibition]);

  const wallPhotoIds = useMemo(
    () => [...new Set(items.filter((item) => item.photoId).map((item) => item.photoId))],
    [items],
  );
  const wallPhotosQuery = useQuery({
    queryKey: ['photos', 'exhibition-wall', wallPhotoIds],
    queryFn: () => api.photosByIds(wallPhotoIds),
    enabled: wallPhotoIds.length > 0,
  });

  const photoMap = useMemo(() => {
    const map = new Map<string, Photo>();
    for (const photo of stripQuery.data?.items ?? []) map.set(photo.id, photo);
    for (const photo of wallPhotosQuery.data?.items ?? []) map.set(photo.id, photo);
    return map;
  }, [stripQuery.data, wallPhotosQuery.data]);

  const flush = useCallback(async () => {
    if (saveTimer.current) {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const next = pendingRef.current;
    if (!next) return;
    pendingRef.current = null;
    setSaving(true);
    try {
      const saved = await api.saveExhibition({ items: next });
      queryClient.setQueryData(['exhibition'], saved);
      setSavedAt(new Date().toLocaleTimeString('zh-CN', { hour12: false }));
    } catch (err) {
      pendingRef.current = next;
      toast((err as ApiError).message, 'error');
    } finally {
      setSaving(false);
    }
  }, [queryClient, toast]);

  const queueSave = useCallback(
    (next: ExhibitionItem[]) => {
      pendingRef.current = next;
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => {
        void flush();
      }, 400);
    },
    [flush],
  );

  // 关掉页面/切走前把没来得及防抖保存的改动补发一次
  useEffect(
    () => () => {
      if (saveTimer.current) {
        window.clearTimeout(saveTimer.current);
        saveTimer.current = null;
      }
      if (pendingRef.current) {
        void api.saveExhibition({ items: pendingRef.current }).catch(() => undefined);
        pendingRef.current = null;
      }
    },
    [],
  );

  const mutateItems = useCallback(
    (updater: (prev: ExhibitionItem[]) => ExhibitionItem[]) => {
      setItems((prev) => {
        const next = updater(prev);
        itemsRef.current = next;
        queueSave(next);
        return next;
      });
    },
    [queueSave],
  );

  const placePhoto = useCallback(
    (photoId: string, at?: { x: number; y: number }) => {
      const id = crypto.randomUUID();
      mutateItems((prev) => {
        const spot = nextPlacement(prev);
        const item: ExhibitionItem = {
          id,
          photoId,
          frame: 'black',
          x: at?.x ?? spot.x,
          y: at?.y ?? spot.y,
          scale: spot.scale,
          label: '',
          z: topZ(prev) + 1,
        };
        return [...prev, item];
      });
      setSelectedId(id);
    },
    [mutateItems],
  );

  const addPhotos = useCallback(
    (photos: Photo[]) => {
      if (photos.length === 0) return;
      mutateItems((prev) => {
        let list = prev;
        for (const photo of photos) {
          const spot = nextPlacement(list);
          list = [
            ...list,
            {
              id: crypto.randomUUID(),
              photoId: photo.id,
              frame: 'black',
              x: spot.x,
              y: spot.y,
              scale: spot.scale,
              label: '',
              z: topZ(list) + 1,
            },
          ];
        }
        return list;
      });
      toast(`挂上 ${photos.length} 件作品`);
    },
    [mutateItems, toast],
  );

  const enterMode = (next: Mode) => {
    if (next === 'visit') {
      setEntering(true);
      window.setTimeout(() => setEntering(false), 1000);
    }
    setSelectedId(null);
    setSpotlightId(null);
    setPendingPhotoId(null);
    setMode(next);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (spotlightId) {
        setSpotlightId(null);
        return;
      }
      if (mode !== 'card') {
        if (mode === 'edit') void flush();
        setMode('card');
        setSelectedId(null);
        setPendingPhotoId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, spotlightId, flush]);

  const selected = items.find((item) => item.id === selectedId) ?? null;
  const selectedPhoto = selected ? photoMap.get(selected.photoId) : undefined;
  const spotlightItem = items.find((item) => item.id === spotlightId) ?? null;

  const beginDrag = (event: ReactPointerEvent<HTMLElement>, item: ExhibitionItem) => {
    if (mode !== 'edit') return;
    event.stopPropagation();
    event.preventDefault();
    setSelectedId(item.id);
    setPendingPhotoId(null);
    const rect = wallRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const startX = event.clientX;
    const startY = event.clientY;
    const originX = item.x;
    const originY = item.y;
    let moved = false;

    const onMove = (moveEvent: PointerEvent) => {
      const dx = (moveEvent.clientX - startX) / rect.width;
      const dy = (moveEvent.clientY - startY) / rect.height;
      if (!moved && Math.hypot(dx * rect.width, dy * rect.height) < 3) return;
      moved = true;
      setItems((prev) => {
        const next = prev.map((entry) =>
          entry.id === item.id
            ? {
                ...entry,
                x: Math.min(1, Math.max(0, Math.round((originX + dx) * 10000) / 10000)),
                y: Math.min(1, Math.max(0, Math.round((originY + dy) * 10000) / 10000)),
              }
            : entry,
        );
        itemsRef.current = next;
        return next;
      });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (moved) queueSave(itemsRef.current);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const onWallClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (mode !== 'edit') return;
    if (pendingPhotoId) {
      const rect = wallRef.current?.getBoundingClientRect();
      if (!rect) return;
      const point = wallPointFromClient(event.clientX, event.clientY, rect);
      placePhoto(pendingPhotoId, point);
      setPendingPhotoId(null);
      return;
    }
    // 点在作品上时保持作品选中，只有点空白墙面才取消选择。
    if (clickedInsideWork(event.target as HTMLElement)) return;
    setSelectedId(null);
  };

  const onWallDrop = (event: ReactDragEvent<HTMLDivElement>) => {
    if (mode !== 'edit') return;
    event.preventDefault();
    const photoId = event.dataTransfer.getData('text/photo-id');
    const rect = wallRef.current?.getBoundingClientRect();
    if (!photoId || !rect) return;
    const point = wallPointFromClient(event.clientX, event.clientY, rect);
    placePhoto(photoId, point);
  };

  const updateSelected = (patch: Partial<ExhibitionItem>) => {
    if (!selected) return;
    mutateItems((prev) => prev.map((item) => (item.id === selected.id ? { ...item, ...patch } : item)));
  };

  const removeSelected = () => {
    if (!selected) return;
    mutateItems((prev) => prev.filter((item) => item.id !== selected.id));
    setSelectedId(null);
    toast('作品已取下，照片还在库里');
  };

  const renderWall = (interactive: boolean, visiting: boolean) => (
    <div
      className={`ex-wall ${interactive ? 'is-edit' : ''} ${visiting ? 'is-visit' : ''} ${
        pendingPhotoId ? 'is-placing' : ''
      }`}
      ref={wallRef}
      onClick={onWallClick}
      onDragOver={(event) => {
        if (mode === 'edit') event.preventDefault();
      }}
      onDrop={onWallDrop}
    >
      {items.length === 0 ? (
        <div className="ex-wall-empty">
          <p>这面墙还空着</p>
          <span>把照片挂上来，给它一面自己的墙</span>
        </div>
      ) : (
        sortForDisplay(items).map((item) => (
          <WorkView
            key={item.id}
            item={item}
            photo={photoMap.get(item.photoId)}
            selected={item.id === selectedId && mode === 'edit'}
            interactive={interactive}
            onPointerDown={(event) => beginDrag(event, item)}
            onOpen={visiting ? () => setSpotlightId(item.id) : undefined}
          />
        ))
      )}
      <div className="ex-wall-light" aria-hidden="true" />
    </div>
  );

  const card = (
    <div className="ex-card">
      <div className="ex-card-wall">
        {items.length === 0 ? (
          <div className="ex-card-empty">空墙</div>
        ) : (
          sortForDisplay(items).map((item) => {
            const photo = photoMap.get(item.photoId);
            const aspect = photo && photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 4 / 3;
            const box = displayBox(item.scale, aspect);
            return (
              <span
                key={item.id}
                className={`ex-card-work frame-${item.frame}`}
                style={{
                  left: `${item.x * 100}%`,
                  top: `${item.y * 100}%`,
                  width: `${box.width * 100}%`,
                  height: `${box.height * 100}%`,
                  zIndex: item.z,
                }}
              >
                {photo ? <img src={thumbUrl(photo, '240')} alt="" /> : null}
              </span>
            );
          })
        )}
      </div>
      <div className="ex-card-meta">
        <div>
          <p className="eyebrow">个人作品展</p>
          <h2>{exhibition?.name ?? '我的展厅'}</h2>
          <p className="muted">
            {items.length > 0 ? `墙上 ${items.length} 件作品` : '一面白墙，等你第一次布展'}
            {exhibition?.updatedAt ? ` · 最近布展 ${new Date(exhibition.updatedAt).toLocaleDateString('zh-CN')}` : ''}
          </p>
        </div>
        <div className="ex-card-actions">
          <button className="btn small" onClick={() => enterMode('edit')}>
            布展模式
          </button>
          <button className="btn ghost small" onClick={() => enterMode('visit')} disabled={items.length === 0}>
            参观模式
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className={`page ex-page mode-${mode}`}>
      <div className="ex-inner">
        {mode === 'card' ? (
          <>
            <header className="ex-head">
              <div>
                <p className="eyebrow">个人作品展</p>
                <h1>展厅</h1>
                <p className="muted ex-sub">第一版只有一间展厅：一面白墙、三种相框、一张展签。</p>
              </div>
              <Link to="/" className="btn ghost small">
                回首页
              </Link>
            </header>
            {exhibitionQuery.isLoading ? (
              <div className="center-note">
                <span className="spinner" />
              </div>
            ) : (
              <>
                {card}
                {items.length === 0 ? (
                  <div className="ex-empty-tip">
                    <p>这面墙还空着。</p>
                    <button className="btn small" onClick={() => enterMode('edit')}>
                      进去布展
                    </button>
                  </div>
                ) : null}
              </>
            )}
          </>
        ) : (
          <>
            <header className="ex-mode-head">
              <div className="ex-mode-left">
                <button
                  className="btn text small"
                  onClick={() => {
                    if (mode === 'edit') void flush();
                    setMode('card');
                    setSelectedId(null);
                    setSpotlightId(null);
                  }}
                >
                  ← 回展厅卡
                </button>
                <span className="ex-mode-title">{mode === 'edit' ? '布展模式' : '参观模式'}</span>
              </div>
              <div className="ex-mode-right">
                {mode === 'edit' ? (
                  <>
                    <span className="ex-save-state">
                      {saving ? '保存中…' : savedAt ? `已保存 ${savedAt}` : '改动会自动保存'}
                    </span>
                    <button
                      className="btn ghost small"
                      onClick={() =>
                        openDrawer({
                          mode: 'select',
                          multiple: true,
                          title: '挑照片挂上墙',
                          sourceModule: 'exhibition',
                          onConfirm: (photos) => addPhotos(photos),
                        })
                      }
                    >
                      从照片库存取
                    </button>
                  </>
                ) : (
                  <button
                    className="btn ghost small"
                    onClick={() => {
                      setSpotlightId(null);
                      setMode('card');
                    }}
                  >
                    结束参观
                  </button>
                )}
              </div>
            </header>

            <div className="ex-stage">
              <div className={`ex-stage-wall ${entering ? 'is-entering' : ''}`}>
                {renderWall(mode === 'edit', mode === 'visit')}
              </div>

              {mode === 'edit' ? (
                <aside className="ex-inspector">
                  {pendingPhotoId ? (
                    <p className="ex-hint">已选好一张照片，点墙面任意位置放置。</p>
                  ) : (
                    <p className="ex-hint">
                      {items.length === 0
                        ? '从下面的照片条拖一张到墙上，或点选照片再点墙面。'
                        : '拖动作品调整位置；点选后可换框、改大小、写展签。'}
                    </p>
                  )}
                  {selected && selectedPhoto ? (
                    <div className="ex-inspector-body">
                      <div className="ex-inspector-photo">
                        <img src={thumbUrl(selectedPhoto, '640')} alt={selectedPhoto.originalName} />
                      </div>
                      <div className="ex-field">
                        <span className="ex-field-label">相框</span>
                        <div className="ex-frames">
                          {FRAME_STYLES.map((frame) => (
                            <button
                              key={frame}
                              className={`ex-frame-btn frame-${frame} ${selected.frame === frame ? 'is-active' : ''}`}
                              title={FRAME_PRESETS[frame].hint}
                              onClick={() => updateSelected({ frame })}
                            >
                              <span className={`ex-frame-swatch frame-${frame}`} />
                              {FRAME_PRESETS[frame].label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="ex-field">
                        <span className="ex-field-label">
                          大小 <em>{Math.round(selected.scale * 100)}%</em>
                        </span>
                        <input
                          type="range"
                          min={Math.round(ITEM_MIN_SCALE * 100)}
                          max={Math.round(ITEM_MAX_SCALE * 100)}
                          step={Math.round(SCALE_STEP * 100)}
                          value={Math.round(selected.scale * 100)}
                          onChange={(event) => updateSelected({ scale: clampScale(Number(event.target.value) / 100) })}
                        />
                      </div>
                      <div className="ex-field">
                        <span className="ex-field-label">展签</span>
                        <input
                          className="input"
                          value={selected.label}
                          maxLength={80}
                          placeholder="例如：2024 年夏，青岛"
                          onChange={(event) => updateSelected({ label: event.target.value })}
                        />
                      </div>
                      <div className="ex-inspector-actions">
                        <button className="btn ghost small" onClick={() => setSelectedId(null)}>
                          取消选择
                        </button>
                        <button className="btn danger small" onClick={removeSelected}>
                          从墙上取下
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="ex-muted-line">还没有选中作品。</p>
                  )}
                </aside>
              ) : null}
            </div>

            {mode === 'edit' ? (
              <div className="ex-strip">
                <div className="ex-strip-head">
                  <span>照片库</span>
                  <span className="muted">拖到墙上，或点一下再点墙面</span>
                </div>
                <div className="ex-strip-list">
                  {(stripQuery.data?.items ?? []).map((photo) => (
                    <button
                      key={photo.id}
                      className={`ex-strip-item ${pendingPhotoId === photo.id ? 'is-picked' : ''}`}
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.setData('text/photo-id', photo.id);
                        event.dataTransfer.effectAllowed = 'copy';
                      }}
                      onClick={() => setPendingPhotoId((prev) => (prev === photo.id ? null : photo.id))}
                      title={photo.originalName}
                    >
                      <img src={thumbUrl(photo, '240')} alt={photo.originalName} draggable={false} />
                    </button>
                  ))}
                  {stripQuery.data && stripQuery.data.items.length === 0 ? (
                    <p className="muted">照片库还是空的，先从顶栏的 ＋ 导入。</p>
                  ) : null}
                </div>
              </div>
            ) : null}

            {spotlightItem
              ? (() => {
                  const photo = photoMap.get(spotlightItem.photoId);
                  return (
                    <div className="ex-spotlight" onClick={() => setSpotlightId(null)}>
                      <div className="ex-spotlight-inner">
                        {photo ? <img src={thumbUrl(photo, '1600')} alt={photo.originalName} /> : null}
                        <div className="ex-spotlight-label">
                          <p>{spotlightItem.label.trim() || photo?.originalName || '未命名作品'}</p>
                          <span>{FRAME_PRESETS[spotlightItem.frame].label} · 点击任意处返回墙面</span>
                        </div>
                      </div>
                    </div>
                  );
                })()
              : null}
          </>
        )}
      </div>
    </div>
  );
}
