import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ChangeEvent,
  CSSProperties,
  DragEvent as ReactDragEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, thumbUrl } from '../api.ts';
import { moveItem } from '../../shared/order.ts';
import {
  artworkMeta,
  favoriteId,
  isFavorite,
  loadFavorites,
  removeFavorite,
  saveFavorites,
  toggleFavorite,
} from '../../shared/artworkFavorites.ts';
import type { FavoriteArtwork } from '../../shared/artworkFavorites.ts';
import { useApp } from '../state.ts';
import {
  FRAME_PRESETS,
  FRAME_STYLES,
  ITEM_MAX_SCALE,
  ITEM_MIN_SCALE,
  clampCoordinate,
  clampScale,
  clickedInsideWork,
  coverItemOfHall,
  displayBox,
  itemCountOfHall,
  itemDisplayBox,
  labelPoint,
  nextPlacement,
  resizeItemBox,
  sortForDisplay,
  stepWallIndex,
  topZ,
  wallPointFromClient,
} from '../../shared/exhibition.ts';
import type { ItemBox, ResizeDir } from '../../shared/exhibition.ts';
import {
  EXHIBITION_SPACES,
  EXHIBITION_SPACE_IDS,
  normalizeExhibitionSpace,
  spaceCssVars,
} from '../../shared/exhibitionSpace.ts';
import {
  DEFAULT_ROOM_CAMERA,
  ROOM_FLOOR_RATIO,
  ROOM_PITCH_PER_PX,
  ROOM_WALL_HEIGHT,
  ROOM_WALL_WIDTH,
  ROOM_YAW_PER_PX,
  clampPitch,
  normalizeYaw,
  roomAngles,
  roomRadius,
  walkDepth,
  yawToward,
} from '../../shared/room.ts';
import type { RoomCamera } from '../../shared/room.ts';
import type {
  Exhibition,
  ExhibitionItem,
  ExhibitionSpace,
  ExhibitionWall,
  FrameStyle,
  Photo,
} from '../../shared/types.ts';
import '../styles/exhibition.css';

type Mode = 'card' | 'edit' | 'visit';

const SCALE_STEP = 0.02;
const RESIZE_DIRS: ResizeDir[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];

function frameBorder(frame: FrameStyle, scale: number): number {
  if (frame === 'none') return 0;
  const base = frame === 'wood' ? 30 : 24;
  return Math.max(3, Math.round(scale * base));
}

/**
 * 空间构件全部用代码画出来：墙脚、天窗、转角、长廊透视都由渐变和几何块拼成，
 * 没有贴图也能看出五种空间的差别。
 */
function SpaceDecor({ space }: { space: ExhibitionSpace }) {
  if (space === 'preface') {
    return (
      <div className="ex-decor ex-decor-preface" aria-hidden="true">
        <div className="ex-preface-body">
          <p className="ex-preface-en">PREFACE</p>
          <p>记忆不是按时间排列的，它藏在光线、气味和某一次回头的瞬间里。</p>
          <p>这些照片记录的是一个普通人对日常的凝视，也是一次关于空间的练习。</p>
        </div>
        <div className="ex-preface-side">
          <span>记忆的房间</span>
          <em>THE ROOM OF MEMORY</em>
        </div>
        <span className="ex-preface-curator">策展人 · 本人</span>
        <span className="ex-floor" />
      </div>
    );
  }
  if (space === 'skylight') {
    return (
      <div className="ex-decor ex-decor-skylight" aria-hidden="true">
        <span className="ex-skylight-panel" />
        <span className="ex-skylight-rail" />
        <span className="ex-floor" />
      </div>
    );
  }
  if (space === 'corner') {
    return (
      <div className="ex-decor ex-decor-corner" aria-hidden="true">
        <span className="ex-corner-wing is-left" />
        <span className="ex-corner-wing is-right" />
        <span className="ex-corner-seam" />
        <span className="ex-floor" />
      </div>
    );
  }
  if (space === 'corridor') {
    return (
      <div className="ex-decor ex-decor-corridor" aria-hidden="true">
        <span className="ex-corridor-side is-left" />
        <span className="ex-corridor-side is-right" />
        <span className="ex-corridor-ceiling" />
        <span className="ex-floor" />
      </div>
    );
  }
  return (
    <div className="ex-decor ex-decor-standard" aria-hidden="true">
      <span className="ex-standard-rail" />
      <span className="ex-floor" />
    </div>
  );
}

function WorkView({
  item,
  photo,
  selected,
  interactive,
  onPointerDown,
  onResizeStart,
  onOpen,
}: {
  item: ExhibitionItem;
  photo: Photo | undefined;
  selected: boolean;
  interactive: boolean;
  onPointerDown?: (event: ReactPointerEvent<HTMLElement>) => void;
  onResizeStart?: (event: ReactPointerEvent<HTMLElement>, dir: ResizeDir) => void;
  onOpen?: () => void;
}) {
  const aspect = photo && photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 4 / 3;
  const border = frameBorder(item.frame, item.scale);
  const box = itemDisplayBox(item, aspect);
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
      {selected ? <span className="ex-work-grip" aria-hidden="true" /> : null}
      {selected && onResizeStart
        ? RESIZE_DIRS.map((dir) => (
            <span
              key={dir}
              className={`ex-handle dir-${dir}`}
              aria-hidden="true"
              onPointerDown={(event) => {
                event.stopPropagation();
                onResizeStart(event, dir);
              }}
            />
          ))
        : null}
    </figure>
  );
}

export default function ExhibitionPage() {
  const { toast, openDrawer } = useApp();
  const queryClient = useQueryClient();
  const hallsQuery = useQuery({ queryKey: ['exhibition-halls'], queryFn: api.exhibitionHalls });
  const stripQuery = useQuery({
    queryKey: ['photos', 'exhibition-strip'],
    queryFn: () => api.photos(0, 60),
  });

  const [hallId, setHallId] = useState<string | null>(null);
  const [wallIndex, setWallIndex] = useState(0);
  const [mode, setMode] = useState<Mode>('card');
  const [items, setItems] = useState<ExhibitionItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [spotlightId, setSpotlightId] = useState<string | null>(null);
  const [pendingPhotoId, setPendingPhotoId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [entering, setEntering] = useState(false);
  const [wallMenu, setWallMenu] = useState<{ x: number; y: number; wallId: string } | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createSpace, setCreateSpace] = useState<ExhibitionSpace>('standard');
  const [creating, setCreating] = useState(false);
  const [camera, setCamera] = useState<RoomCamera>(DEFAULT_ROOM_CAMERA);
  const [roomDragging, setRoomDragging] = useState(false);
  const [favorites, setFavorites] = useState<FavoriteArtwork[]>(() => loadFavorites());
  const [infoOpen, setInfoOpen] = useState(false);
  const [favViewId, setFavViewId] = useState<string | null>(null);
  const [autoTour, setAutoTour] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioName, setAudioName] = useState('');
  const [audioPlaying, setAudioPlaying] = useState(false);

  const halls = hallsQuery.data ?? [];
  const hall = halls.find((entry) => entry.id === hallId) ?? null;
  const spaceId = normalizeExhibitionSpace(hall?.space);
  const sceneStyle = hall ? spaceCssVars(hall.space, hall.textures) : undefined;
  const safeWallIndex = hall ? Math.min(wallIndex, Math.max(0, hall.walls.length - 1)) : 0;
  const wall = hall?.walls[safeWallIndex] ?? null;

  const wallRef = useRef<HTMLDivElement>(null);
  const itemsRef = useRef<ExhibitionItem[]>([]);
  const pendingRef = useRef<ExhibitionItem[] | null>(null);
  const targetRef = useRef<{ hallId: string; wallId: string } | null>(null);
  const saveTimer = useRef<number | null>(null);
  const wallDragIndex = useRef<number | null>(null);
  const roomRef = useRef<HTMLDivElement>(null);
  const roomDragRef = useRef<{ x: number; y: number; yaw: number; pitch: number; moved: boolean } | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    targetRef.current = hall && wall ? { hallId: hall.id, wallId: wall.id } : null;
  }, [hall?.id, wall?.id]);

  // 切墙/换展厅时把编辑内容换成当前墙面的作品
  useEffect(() => {
    if (!wall) {
      setItems([]);
      itemsRef.current = [];
      return;
    }
    setItems(wall.items);
    itemsRef.current = wall.items;
    setSelectedId(null);
    setSpotlightId(null);
    setPendingPhotoId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wall?.id]);

  const wallPhotoIds = useMemo(
    () => [...new Set(items.filter((item) => item.photoId).map((item) => item.photoId))],
    [items],
  );
  const wallPhotosQuery = useQuery({
    queryKey: ['photos', 'exhibition-wall', wallPhotoIds],
    queryFn: () => api.photosByIds(wallPhotoIds),
    enabled: wallPhotoIds.length > 0,
  });

  // 漫游时一圈墙上的作品都要显示，照片得一次取齐，切墙才不会闪空
  const roomPhotoIds = useMemo(() => {
    const ids = new Set<string>();
    for (const entry of hall?.walls ?? []) {
      for (const item of entry.items) ids.add(item.photoId);
    }
    return [...ids];
  }, [hall]);
  const roomPhotosQuery = useQuery({
    queryKey: ['photos', 'exhibition-room', roomPhotoIds],
    queryFn: () => api.photosByIds(roomPhotoIds),
    enabled: mode === 'visit' && roomPhotoIds.length > 0,
  });

  const photoMap = useMemo(() => {
    const map = new Map<string, Photo>();
    for (const photo of stripQuery.data?.items ?? []) map.set(photo.id, photo);
    for (const photo of wallPhotosQuery.data?.items ?? []) map.set(photo.id, photo);
    for (const photo of roomPhotosQuery.data?.items ?? []) map.set(photo.id, photo);
    return map;
  }, [stripQuery.data, wallPhotosQuery.data, roomPhotosQuery.data]);

  const cacheHall = useCallback(
    (saved: Exhibition) => {
      queryClient.setQueryData<Exhibition[]>(['exhibition-halls'], (prev) =>
        prev ? prev.map((entry) => (entry.id === saved.id ? saved : entry)) : prev,
      );
    },
    [queryClient],
  );

  const flush = useCallback(async () => {
    if (saveTimer.current) {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const next = pendingRef.current;
    const target = targetRef.current;
    if (!next || !target) return;
    pendingRef.current = null;
    setSaving(true);
    try {
      const saved = await api.saveExhibitionWall(target.hallId, target.wallId, { items: next });
      cacheHall(saved);
      setSavedAt(new Date().toLocaleTimeString('zh-CN', { hour12: false }));
    } catch (err) {
      pendingRef.current = next;
      toast((err as ApiError).message, 'error');
    } finally {
      setSaving(false);
    }
  }, [cacheHall, toast]);

  const queueSave = useCallback(
    (next: ExhibitionItem[]) => {
      if (!targetRef.current) return;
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
      const target = targetRef.current;
      if (pendingRef.current && target) {
        void api
          .saveExhibitionWall(target.hallId, target.wallId, { items: pendingRef.current })
          .catch(() => undefined);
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

  const createHall = async () => {
    if (creating) return;
    const fallback = `展厅 ${halls.length + 1}`;
    const name = createName.trim() || fallback;
    setCreating(true);
    try {
      const created = await api.createExhibition(name, createSpace);
      await queryClient.invalidateQueries({ queryKey: ['exhibition-halls'] });
      setHallId(created.id);
      setWallIndex(0);
      setMode('card');
      setSelectedId(null);
      setCreateOpen(false);
      setCreateName('');
      setCreateSpace('standard');
      toast('展厅建好了，可以开始布展');
    } catch (err) {
      toast((err as ApiError).message, 'error');
    } finally {
      setCreating(false);
    }
  };

  /** 切换空间预设：只改场景结构与光影，墙面上的作品不受影响。 */
  const changeSpace = async (space: ExhibitionSpace) => {
    if (!hall || space === spaceId) return;
    try {
      const saved = await api.updateExhibition(hall.id, { space });
      cacheHall(saved);
      toast(`已换成「${EXHIBITION_SPACES[space].label}」`);
    } catch (err) {
      toast((err as ApiError).message, 'error');
    }
  };

  const pickSpaceTexture = (slot: 'wall' | 'floor' | 'sky') => {
    if (!hall) return;
    const labels = { wall: '墙面肌理', floor: '地面材质', sky: '天光贴图' } as const;
    openDrawer({
      mode: 'select',
      multiple: false,
      title: `选一张照片作为${labels[slot]}`,
      sourceModule: 'exhibition',
      onConfirm: (photos) => {
        const photo = photos[0];
        if (!photo) return;
        void (async () => {
          try {
            const saved = await api.updateExhibition(hall.id, {
              textures: { ...hall.textures, [slot]: photo.id },
            });
            cacheHall(saved);
            toast(`${labels[slot]}已换上`);
          } catch (err) {
            toast((err as ApiError).message, 'error');
          }
        })();
      },
    });
  };

  const clearSpaceTexture = async (slot: 'wall' | 'floor' | 'sky') => {
    if (!hall) return;
    const next = { ...hall.textures };
    delete next[slot];
    try {
      const saved = await api.updateExhibition(hall.id, { textures: next });
      cacheHall(saved);
    } catch (err) {
      toast((err as ApiError).message, 'error');
    }
  };

  const addWall = async () => {
    if (!hall) return;
    const name = window.prompt('给新墙面起个名字', `墙面 ${hall.walls.length + 1}`);
    if (name === null) return;
    if (mode === 'edit') await flush();
    try {
      const saved = await api.addExhibitionWall(hall.id, name.trim() || undefined);
      cacheHall(saved);
      setWallIndex(saved.walls.length - 1);
      setMode('card');
      toast('新墙面加好了，可以挂照片');
    } catch (err) {
      toast((err as ApiError).message, 'error');
    }
  };

  const deleteWall = async (wallId: string) => {
    setWallMenu(null);
    if (!hall) return;
    const target = hall.walls.find((entry) => entry.id === wallId);
    if (!target) return;
    if (hall.walls.length <= 1) {
      toast('至少保留一面墙', 'error');
      return;
    }
    if (!window.confirm(`删除「${target.name}」？墙上的作品会一起移除。`)) return;
    if (mode === 'edit') await flush();
    try {
      const saved = await api.deleteExhibitionWall(hall.id, wallId);
      cacheHall(saved);
      const activeIndex = saved.walls.findIndex((entry) => entry.id === wall?.id);
      setWallIndex(activeIndex >= 0 ? activeIndex : Math.max(0, Math.min(safeWallIndex, saved.walls.length - 1)));
      setSelectedId(null);
      setSpotlightId(null);
      toast('墙面已删除');
    } catch (err) {
      toast((err as ApiError).message, 'error');
    }
  };

  const reorderWalls = async (from: number | null, to: number) => {
    if (!hall || from === null || from === to) return;
    const activeId = wall?.id ?? null;
    const nextOrder = moveItem(
      hall.walls.map((entry) => entry.id),
      from,
      to,
    );
    if (mode === 'edit') await flush();
    try {
      const saved = await api.reorderExhibitionWalls(hall.id, nextOrder);
      cacheHall(saved);
      if (activeId) setWallIndex(Math.max(0, saved.walls.findIndex((entry) => entry.id === activeId)));
      toast('墙面顺序已更新');
    } catch (err) {
      toast((err as ApiError).message, 'error');
    }
  };

  const switchWall = async (index: number) => {
    if (index === safeWallIndex) return;
    if (mode === 'edit') await flush();
    setAutoTour(false);
    setWallIndex(index);
    setSelectedId(null);
    setSpotlightId(null);
    setPendingPhotoId(null);
  };

  const exitToHalls = async () => {
    if (mode === 'edit') await flush();
    setMode('card');
    setHallId(null);
    setWallIndex(0);
    setSelectedId(null);
    setSpotlightId(null);
  };

  const enterMode = (next: Mode) => {
    if (next === 'visit') {
      setEntering(true);
      window.setTimeout(() => setEntering(false), 320);
    }
    setSelectedId(null);
    setSpotlightId(null);
    setPendingPhotoId(null);
    setMode(next);
  };

  // 进入参观或切墙时，镜头平滑转到正对那面墙
  useEffect(() => {
    if (mode !== 'visit' || !hall) return;
    const angles = roomAngles(hall.walls.length);
    setCamera({ yaw: angles[safeWallIndex] ?? 0, pitch: 0, depth: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, safeWallIndex, hall?.id, hall?.walls.length]);

  // 自动漫游：按墙面顺序慢慢推进，用户一动手就停下
  useEffect(() => {
    if (!autoTour || mode !== 'visit' || !hall || hall.walls.length < 2) return;
    const timer = window.setInterval(() => {
      setWallIndex((prev) => (prev + 1) % hall.walls.length);
      setSelectedId(null);
      setSpotlightId(null);
      setInfoOpen(false);
    }, 4200);
    return () => window.clearInterval(timer);
  }, [autoTour, mode, hall?.id, hall?.walls.length]);

  // 背景音乐只播放用户本地导入的音频，不内置也不伪造任何音源
  useEffect(() => {
    if (!audioUrl) {
      audioRef.current?.pause();
      audioRef.current = null;
      return;
    }
    const audio = new Audio(audioUrl);
    audio.loop = true;
    audio.volume = 0.35;
    audioRef.current = audio;
    if (audioPlaying) void audio.play().catch(() => setAudioPlaying(false));
    return () => {
      audio.pause();
      audioRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioUrl]);

  useEffect(() => {
    if (mode !== 'visit') {
      setAutoTour(false);
      audioRef.current?.pause();
      setAudioPlaying(false);
    }
  }, [mode]);

  useEffect(
    () => () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    },
    [audioUrl],
  );

  const pickAudio = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setAudioName(file.name);
    setAudioUrl(URL.createObjectURL(file));
    setAudioPlaying(true);
    event.target.value = '';
  };

  const toggleAudio = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audioPlaying) {
      audio.pause();
      setAudioPlaying(false);
      return;
    }
    void audio
      .play()
      .then(() => setAudioPlaying(true))
      .catch(() => setAudioPlaying(false));
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (mode === 'visit' && hall && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        event.preventDefault();
        const next = stepWallIndex(safeWallIndex, event.key === 'ArrowRight' ? 1 : -1, hall.walls.length);
        if (next !== safeWallIndex) void switchWall(next);
        return;
      }
      if (event.key !== 'Escape') return;
      if (wallMenu) {
        setWallMenu(null);
        return;
      }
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
  }, [mode, spotlightId, wallMenu, flush, hall, safeWallIndex]);

  const selected = items.find((item) => item.id === selectedId) ?? null;
  const selectedPhoto = selected ? photoMap.get(selected.photoId) : undefined;
  // 参观时一圈墙上的画都可能被点开，查找范围要覆盖整个展厅
  const visitItems = useMemo(() => (hall ? hall.walls.flatMap((entry) => entry.items) : []), [hall]);
  const spotlightItem = (mode === 'visit' ? visitItems : items).find((item) => item.id === spotlightId) ?? null;

  // 作品说明与收藏都以「展厅 + 墙面 + 作品」为定位
  const spotlightWall =
    spotlightItem && hall ? hall.walls.find((entry) => entry.items.some((item) => item.id === spotlightItem.id)) ?? null : null;
  const spotlightMeta = spotlightItem
    ? artworkMeta(spotlightItem, photoMap.get(spotlightItem.photoId)?.originalName)
    : null;
  const spotlightFavId = spotlightItem && hall ? favoriteId(hall.id, spotlightWall?.id ?? '', spotlightItem.id) : '';
  const spotlightFavorited = spotlightFavId ? isFavorite(favorites, spotlightFavId) : false;
  const favView = favorites.find((entry) => entry.id === favViewId) ?? null;

  const commitFavorites = (next: FavoriteArtwork[]) => {
    setFavorites(next);
    saveFavorites(next);
  };

  const closeSpotlight = () => {
    setSpotlightId(null);
    setInfoOpen(false);
  };

  const toggleSpotlightFavorite = () => {
    if (!spotlightItem || !hall || !spotlightMeta) return;
    const entry: FavoriteArtwork = {
      id: favoriteId(hall.id, spotlightWall?.id ?? '', spotlightItem.id),
      hallId: hall.id,
      hallName: hall.name,
      wallId: spotlightWall?.id ?? '',
      wallName: spotlightWall?.name ?? '',
      itemId: spotlightItem.id,
      photoId: spotlightItem.photoId,
      ...spotlightMeta,
      addedAt: new Date().toISOString(),
    };
    const result = toggleFavorite(favorites, entry);
    commitFavorites(result.list);
    toast(result.added ? '已加入收藏' : '已取消收藏');
  };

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

  /** 拖拽相框的边/角，改变作品宽高（可改变相框形状）。 */
  const beginResize = (event: ReactPointerEvent<HTMLElement>, item: ExhibitionItem, dir: ResizeDir) => {
    if (mode !== 'edit') return;
    event.preventDefault();
    event.stopPropagation();
    const rect = wallRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const photo = photoMap.get(item.photoId);
    const aspect = photo && photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 4 / 3;
    const size = itemDisplayBox(item, aspect);
    // 作品的 x/y 是中心点，换成左上角参与边框拖拽计算
    const origin: ItemBox = {
      x: item.x - size.width / 2,
      y: item.y - size.height / 2,
      w: size.width,
      h: size.height,
    };
    const startX = event.clientX;
    const startY = event.clientY;
    setSelectedId(item.id);

    const onMove = (moveEvent: PointerEvent) => {
      const dx = (moveEvent.clientX - startX) / rect.width;
      const dy = (moveEvent.clientY - startY) / rect.height;
      const next = resizeItemBox(origin, dir, dx, dy);
      setItems((prev) => {
        const list = prev.map((entry) =>
          entry.id === item.id
            ? {
                ...entry,
                x: next.x + next.w / 2,
                y: next.y + next.h / 2,
                w: next.w,
                h: next.h,
              }
            : entry,
        );
        itemsRef.current = list;
        return list;
      });
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      queueSave(itemsRef.current);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  /** 展签可以在墙面上自由拖动，位置以墙面相对坐标保存。 */
  const beginLabelDrag = (event: ReactPointerEvent<HTMLElement>, item: ExhibitionItem) => {
    if (mode !== 'edit') return;
    event.preventDefault();
    event.stopPropagation();
    const rect = wallRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const photo = photoMap.get(item.photoId);
    const aspect = photo && photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 4 / 3;
    const origin = labelPoint(item, aspect);
    const startX = event.clientX;
    const startY = event.clientY;
    let moved = false;
    setSelectedId(item.id);

    const onMove = (moveEvent: PointerEvent) => {
      if (!moved && Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < 3) return;
      moved = true;
      const x = clampCoordinate(origin.x + (moveEvent.clientX - startX) / rect.width);
      const y = clampCoordinate(origin.y + (moveEvent.clientY - startY) / rect.height);
      setItems((prev) => {
        const list = prev.map((entry) => (entry.id === item.id ? { ...entry, labelX: x, labelY: y } : entry));
        itemsRef.current = list;
        return list;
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

  /** 底部导航：一键转到某个展区，镜头平滑转过去并回到该展区前方。 */
  const jumpToWall = (index: number) => {
    if (!hall) return;
    const angles = roomAngles(hall.walls.length);
    setAutoTour(false);
    setWallIndex(index);
    setSelectedId(null);
    setSpotlightId(null);
    setCamera((prev) => ({ ...prev, yaw: angles[index] ?? 0, pitch: 0, depth: 0 }));
  };

  const onRoomPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const target = event.target as HTMLElement;
    // 画作与底部导航自己处理点击，不参与转向/移动
    if (target.closest('.ex-work, .ex-fp-nav, .ex-audio')) return;
    setAutoTour(false);
    roomDragRef.current = {
      x: event.clientX,
      y: event.clientY,
      yaw: camera.yaw,
      pitch: camera.pitch,
      moved: false,
    };
    setRoomDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onRoomPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = roomDragRef.current;
    if (!drag) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag.moved = true;
    setCamera((prev) => ({
      ...prev,
      yaw: normalizeYaw(drag.yaw + dx * ROOM_YAW_PER_PX),
      pitch: clampPitch(drag.pitch - dy * ROOM_PITCH_PER_PX),
    }));
  };

  const onRoomPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = roomDragRef.current;
    roomDragRef.current = null;
    setRoomDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (!drag || drag.moved) return;
    const rect = roomRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const xRatio = (event.clientX - rect.left) / rect.width;
    const yRatio = (event.clientY - rect.top) / rect.height;
    // 只有画面下半部分算地面；点墙不动，避免误触
    if (yRatio < ROOM_FLOOR_RATIO) return;
    const radius = roomRadius(hall?.walls.length ?? 1);
    setAutoTour(false);
    setCamera((prev) => ({
      ...prev,
      yaw: yawToward(prev.yaw, xRatio),
      depth: walkDepth(yRatio, radius),
    }));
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
      <SpaceDecor space={spaceId} />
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
            onResizeStart={
              interactive && mode === 'edit'
                ? (event, dir) => beginResize(event, item, dir)
                : undefined
            }
            onOpen={visiting ? () => setSpotlightId(item.id) : undefined}
          />
        ))
      )}
      {items
        .filter((item) => item.label.trim())
        .map((item) => {
          const photo = photoMap.get(item.photoId);
          const aspect = photo && photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 4 / 3;
          const pos = labelPoint(item, aspect);
          return (
            <div
              key={`label-${item.id}`}
              className={`ex-label ${mode === 'edit' ? 'is-editable' : ''}`}
              style={{
                left: `${pos.x * 100}%`,
                top: `${pos.y * 100}%`,
                fontSize: `${item.labelSize ?? 13}px`,
                zIndex: item.z + 20,
              }}
              onPointerDown={(event) => beginLabelDrag(event, item)}
              onClick={(event) => event.stopPropagation()}
            >
              {item.label}
            </div>
          );
        })}
      <div className="ex-wall-light" aria-hidden="true" />
    </div>
  );

  // ---------- 第一人称漫游 ----------
  const roomRadiusPx = hall ? roomRadius(hall.walls.length) : 300;
  const roomAngleList = hall ? roomAngles(hall.walls.length) : [];

  const renderRoomWall = (entry: ExhibitionWall, index: number) => (
    <div
      key={entry.id}
      className={`ex-room-wall ${index === safeWallIndex ? 'is-focused' : ''}`}
      style={{
        width: `${ROOM_WALL_WIDTH}px`,
        height: `${ROOM_WALL_HEIGHT}px`,
        transform: `rotateY(${roomAngleList[index] ?? 0}deg) translateZ(${-roomRadiusPx}px)`,
      }}
    >
      <div className="ex-room-wall-surface">
        {entry.items.length === 0 ? (
          <div className="ex-room-wall-empty">{entry.name}</div>
        ) : (
          sortForDisplay(entry.items).map((item) => (
            <WorkView
              key={item.id}
              item={item}
              photo={photoMap.get(item.photoId)}
              selected={false}
              interactive
              onOpen={() => {
                setAutoTour(false);
                setSpotlightId(item.id);
              }}
            />
          ))
        )}
        {entry.items
          .filter((item) => item.label.trim())
          .map((item) => {
            const photo = photoMap.get(item.photoId);
            const aspect = photo && photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 4 / 3;
            const pos = labelPoint(item, aspect);
            return (
              <div
                key={`label-${item.id}`}
                className="ex-label"
                style={{
                  left: `${pos.x * 100}%`,
                  top: `${pos.y * 100}%`,
                  fontSize: `${item.labelSize ?? 13}px`,
                  zIndex: item.z + 20,
                }}
              >
                {item.label}
              </div>
            );
          })}
        <div className="ex-wall-light" aria-hidden="true" />
      </div>
      <span className="ex-room-wall-name">{entry.name}</span>
    </div>
  );

  const visitRoom = hall ? (
    <div
      className={`ex-room space-${spaceId} ${entering ? 'is-entering' : ''} ${roomDragging ? 'is-dragging' : ''}`}
      ref={roomRef}
      style={
        {
          ...sceneStyle,
          '--fp-yaw': `${-camera.yaw}deg`,
          '--fp-pitch': `${camera.pitch}deg`,
          '--fp-depth': `${camera.depth}px`,
          '--room-w': `${ROOM_WALL_WIDTH}px`,
          '--room-h': `${ROOM_WALL_HEIGHT}px`,
        } as CSSProperties
      }
      onPointerDown={onRoomPointerDown}
      onPointerMove={onRoomPointerMove}
      onPointerUp={onRoomPointerUp}
      onPointerCancel={onRoomPointerUp}
    >
      <div className="ex-room-scene">{hall.walls.map(renderRoomWall)}</div>
      <p className="ex-room-hint">拖动转向 · 上下微调俯仰 · 点地面向前走</p>
      <div className="ex-audio">
        <button className="ex-audio-btn" onClick={() => audioInputRef.current?.click()}>
          {audioName ? '更换音乐' : '导入背景音乐'}
        </button>
        {audioName ? (
          <>
            <button className="ex-audio-btn" onClick={toggleAudio}>
              {audioPlaying ? '暂停' : '播放'}
            </button>
            <span className="ex-audio-name" title={audioName}>
              {audioName}
            </span>
          </>
        ) : (
          <span className="ex-audio-name">可选 · 不内置音源</span>
        )}
        <input
          ref={audioInputRef}
          className="ex-audio-input"
          type="file"
          accept="audio/*"
          onChange={pickAudio}
        />
      </div>
      <nav className="ex-fp-nav" aria-label="展区跳转">
        {hall.walls.map((entry, index) => (
          <button
            key={entry.id}
            className={`ex-fp-nav-item ${index === safeWallIndex ? 'is-active' : ''}`}
            onClick={() => jumpToWall(index)}
          >
            {entry.name}
          </button>
        ))}
      </nav>
    </div>
  ) : null;

  const card = (
    <div className={`ex-card space-${spaceId}`}>
      <div className="ex-card-wall" style={sceneStyle}>
        <SpaceDecor space={spaceId} />
        {items.length === 0 ? (
          <div className="ex-card-empty">空墙</div>
        ) : (
          sortForDisplay(items).map((item) => {
            const photo = photoMap.get(item.photoId);
            const aspect = photo && photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 4 / 3;
            const box = itemDisplayBox(item, aspect);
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
          <p className="eyebrow">
            {hall?.name ?? '个人作品展'}
            {wall ? ` · ${wall.name}` : ''}
          </p>
          <h2>{wall?.name ?? '我的展厅'}</h2>
          <p className="muted">
            {items.length > 0 ? `这面墙 ${items.length} 件作品` : '一面白墙，等你第一次布展'}
            {hall ? ` · 本厅共 ${itemCountOfHall(hall)} 件` : ''}
            {hall?.updatedAt
              ? ` · 最近布展 ${new Date(hall.updatedAt).toLocaleDateString('zh-CN')}`
              : ''}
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

  const wallTabs = hall ? (
    <>
      <div className="ex-wall-tabs">
        {hall.walls.map((entry, index) => (
          <button
            key={entry.id}
            className={`ex-wall-tab ${index === safeWallIndex ? 'is-active' : ''}`}
            draggable
            title="拖动调整墙面顺序；右键删除"
            onDragStart={() => {
              wallDragIndex.current = index;
            }}
            onDragEnd={() => {
              wallDragIndex.current = null;
            }}
            onDragOver={(event) => event.preventDefault()}
            onDrop={() => void reorderWalls(wallDragIndex.current, index)}
            onContextMenu={(event) => {
              event.preventDefault();
              setWallMenu({ x: event.clientX, y: event.clientY, wallId: entry.id });
            }}
            onClick={() => void switchWall(index)}
          >
            {entry.name}
            <i>{entry.items.length}</i>
          </button>
        ))}
        <button className="ex-wall-tab ex-wall-add" onClick={() => void addWall()}>
          ＋ 新墙面
        </button>
      </div>
      {wallMenu ? (
        <>
          <div
            className="ex-menu-backdrop"
            onClick={() => setWallMenu(null)}
            onContextMenu={(event) => {
              event.preventDefault();
              setWallMenu(null);
            }}
          />
          <div className="ex-context-menu" style={{ left: wallMenu.x, top: wallMenu.y }}>
            <button className="ex-context-item" onClick={() => void deleteWall(wallMenu.wallId)}>
              删除这面墙
            </button>
          </div>
        </>
      ) : null}
    </>
  ) : null;

  // 新建展厅：先选空间，再起名字；空间只决定结构与光影，不影响之后挂的画
  const createModal = createOpen ? (
    <div className="ex-modal-backdrop" onClick={() => setCreateOpen(false)}>
      <div
        className="ex-modal"
        role="dialog"
        aria-modal="true"
        aria-label="新建展厅"
        onClick={(event) => event.stopPropagation()}
      >
        <p className="eyebrow">新建展厅</p>
        <h2>选一个空间</h2>
        <label className="ex-field">
          <span className="ex-field-label">展厅名字</span>
          <input
            className="input"
            value={createName}
            maxLength={40}
            placeholder="例如：二〇二四 · 夏"
            onChange={(event) => setCreateName(event.target.value)}
          />
        </label>
        <div className="ex-space-options">
          {EXHIBITION_SPACE_IDS.map((id) => (
            <button
              key={id}
              className={`ex-space-option ${createSpace === id ? 'is-active' : ''}`}
              onClick={() => setCreateSpace(id)}
            >
              <strong>{EXHIBITION_SPACES[id].label}</strong>
              <span>{EXHIBITION_SPACES[id].description}</span>
            </button>
          ))}
        </div>
        <div className="ex-modal-actions">
          <button className="btn ghost small" onClick={() => setCreateOpen(false)}>
            取消
          </button>
          <button className="btn small" onClick={() => void createHall()} disabled={creating}>
            {creating ? '创建中…' : '创建展厅'}
          </button>
        </div>
      </div>
    </div>
  ) : null;

  // 展厅总览：从首页进来先看各展厅入口和新建入口
  if (!hallId || !hall) {
    return (
      <div className="page ex-page">
        <div className="ex-inner">
          <header className="ex-head">
            <div>
              <p className="eyebrow">个人作品展</p>
              <h1>展厅</h1>
              <p className="muted ex-sub">挑一间展厅进去，每间展厅都可以有多面墙。</p>
            </div>
            <Link to="/" className="btn ghost small">
              回首页
            </Link>
          </header>

          {hallsQuery.isLoading ? (
            <div className="center-note">
              <span className="spinner" />
            </div>
          ) : (
            <div className="hall-grid">
              {halls.map((entry) => {
                const cover = coverItemOfHall(entry);
                return (
                  <button
                    key={entry.id}
                    className="hall-card"
                    onClick={() => {
                      setHallId(entry.id);
                      setWallIndex(0);
                      setMode('card');
                    }}
                  >
                    <span className="hall-card-preview">
                      {cover ? (
                        <img src={`/media/thumb/${cover.photoId}/640`} alt="" />
                      ) : (
                        <span className="hall-card-empty">空展厅</span>
                      )}
                    </span>
                    <span className="hall-card-meta">
                      <strong>{entry.name}</strong>
                      <span className="muted small">
                        {EXHIBITION_SPACES[normalizeExhibitionSpace(entry.space)].label} · {entry.walls.length} 面墙 ·{' '}
                        {itemCountOfHall(entry)} 件作品
                      </span>
                    </span>
                  </button>
                );
              })}
              <button
                className="hall-card hall-new"
                onClick={() => {
                  setCreateName(`展厅 ${halls.length + 1}`);
                  setCreateSpace('standard');
                  setCreateOpen(true);
                }}
              >
                <span className="hall-card-preview hall-new-preview">＋</span>
                <span className="hall-card-meta">
                  <strong>新建展厅</strong>
                  <span className="muted small">从一个空房间开始</span>
                </span>
              </button>
            </div>
          )}

          {favorites.length > 0 ? (
            <section className="ex-fav-section">
              <div className="ex-fav-head">
                <div>
                  <p className="eyebrow">我的收藏</p>
                  <h2>收藏的作品</h2>
                </div>
                <span className="muted small">{favorites.length} 件</span>
              </div>
              <div className="ex-fav-grid">
                {favorites.map((entry) => (
                  <div key={entry.id} className="ex-fav-card">
                    <button className="ex-fav-open" onClick={() => setFavViewId(entry.id)}>
                      <span className="ex-fav-thumb">
                        <img
                          src={`/media/thumb/${entry.photoId}/640`}
                          alt={entry.title}
                          onError={(event) => {
                            event.currentTarget.style.display = 'none';
                          }}
                        />
                      </span>
                      <span className="ex-fav-meta">
                        <strong>{entry.title}</strong>
                        <span>
                          {entry.artist}
                          {entry.year !== '—' ? ` · ${entry.year}` : ''}
                          {entry.wallName ? ` · ${entry.wallName}` : ''}
                        </span>
                      </span>
                    </button>
                    <button
                      className="ex-fav-remove"
                      title="取消收藏"
                      aria-label={`取消收藏 ${entry.title}`}
                      onClick={() => commitFavorites(removeFavorite(favorites, entry.id))}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {createModal}

          {favView ? (
            <div className="ex-spotlight" onClick={() => setFavViewId(null)}>
              <button className="ex-spotlight-close" aria-label="关闭" onClick={() => setFavViewId(null)}>
                ×
              </button>
              <div className="ex-spotlight-inner" onClick={(event) => event.stopPropagation()}>
                <img src={`/media/thumb/${favView.photoId}/1600`} alt={favView.title} />
                <div className="ex-spotlight-bar">
                  <div className="ex-spotlight-label">
                    <p>{favView.title}</p>
                    <span>
                      {favView.artist}
                      {favView.year !== '—' ? ` · ${favView.year}` : ''}
                      {favView.hallName ? ` · ${favView.hallName}` : ''}
                    </span>
                  </div>
                  <div className="ex-spotlight-actions">
                    <button
                      className="ex-fav-btn"
                      onClick={() => {
                        commitFavorites(removeFavorite(favorites, favView.id));
                        setFavViewId(null);
                      }}
                    >
                      取消收藏
                    </button>
                  </div>
                </div>
                <p className="ex-fav-view-desc">{favView.description}</p>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className={`page ex-page mode-${mode}`}>
      <div className="ex-inner">
        {mode === 'card' ? (
          <>
            <header className="ex-head">
              <div>
                <button className="btn text small" onClick={() => void exitToHalls()}>
                  ← 全部展厅
                </button>
                <p className="eyebrow">个人作品展</p>
                <h1>{hall.name}</h1>
                <p className="muted ex-sub">点墙名切换展墙，也可以新建一面墙继续布展。</p>
              </div>
              <span className="muted small">
                {hall.walls.length} 面墙 · {itemCountOfHall(hall)} 件作品
              </span>
            </header>

            <section className="ex-space-panel">
              <div className="ex-space-row">
                <span className="ex-space-label">展厅空间</span>
                <div className="ex-space-chips">
                  {EXHIBITION_SPACE_IDS.map((id) => (
                    <button
                      key={id}
                      className={`ex-space-chip ${spaceId === id ? 'is-active' : ''}`}
                      title={EXHIBITION_SPACES[id].description}
                      onClick={() => void changeSpace(id)}
                    >
                      {EXHIBITION_SPACES[id].label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="ex-space-row">
                <span className="ex-space-label">材质槽位</span>
                <div className="ex-space-slots">
                  {(
                    [
                      ['wall', '墙面肌理'],
                      ['floor', '地面材质'],
                      ['sky', '天光贴图'],
                    ] as const
                  ).map(([slot, label]) => {
                    const assigned = Boolean(hall.textures?.[slot]);
                    return (
                      <span key={slot} className={`ex-space-slot ${assigned ? 'is-filled' : ''}`}>
                        <button className="ex-space-slot-pick" onClick={() => pickSpaceTexture(slot)}>
                          {label}
                          <em>{assigned ? '已导入' : '未导入'}</em>
                        </button>
                        {assigned ? (
                          <button
                            className="ex-space-slot-clear"
                            title="恢复程序化肌理"
                            onClick={() => void clearSpaceTexture(slot)}
                          >
                            ×
                          </button>
                        ) : null}
                      </span>
                    );
                  })}
                </div>
              </div>
            </section>

            {wallTabs}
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
                <span className="ex-mode-title">
                  {hall.name} · {wall?.name ?? '墙面'} · {mode === 'edit' ? '布展模式' : '参观模式'}
                </span>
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
                  <>
                    <span className="ex-visit-hint">← → 切换墙面</span>
                    <button
                      className={`btn ghost small ex-tour-toggle ${autoTour ? 'is-on' : ''}`}
                      disabled={hall.walls.length < 2}
                      aria-pressed={autoTour}
                      onClick={() => setAutoTour((prev) => !prev)}
                    >
                      {autoTour ? '停止漫游' : '自动漫游'}
                    </button>
                    <button
                      className="btn ghost small"
                      onClick={() => {
                        setSpotlightId(null);
                        setMode('card');
                      }}
                    >
                      结束参观
                    </button>
                  </>
                )}
              </div>
            </header>

            {wallTabs}

            <div className={`ex-stage space-${spaceId}`} style={sceneStyle}>
              {mode === 'visit' ? (
                visitRoom
              ) : (
                <div className={`ex-stage-wall ${entering ? 'is-entering' : ''}`}>
                  {renderWall(true, false)}
                </div>
              )}

              {mode === 'edit' ? (
                <aside className="ex-inspector">
                  {pendingPhotoId ? (
                    <p className="ex-hint">已选好一张照片，点墙面任意位置放置。</p>
                  ) : (
                    <p className="ex-hint">
                      {items.length === 0
                        ? '从下面的照片条拖一张到墙上，或点选照片再点墙面。'
                        : '拖动作品调整位置；选中后拖边框改形状，展签可以直接拖到想放的位置。'}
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
                          onChange={(event) =>
                            updateSelected({
                              scale: clampScale(Number(event.target.value) / 100),
                              // 手动拖过边框后改回按比例缩放，避免两个尺寸来源打架
                              w: undefined,
                              h: undefined,
                            })
                          }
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
                      <div className="ex-field">
                        <span className="ex-field-label">
                          展签字号 <em>{selected.labelSize ?? 13}px</em>
                        </span>
                        <input
                          type="range"
                          min={10}
                          max={24}
                          step={1}
                          value={selected.labelSize ?? 13}
                          onChange={(event) => updateSelected({ labelSize: Number(event.target.value) })}
                        />
                      </div>
                      <div className="ex-field">
                        <span className="ex-field-label">作品名</span>
                        <input
                          className="input"
                          value={selected.title ?? ''}
                          maxLength={60}
                          placeholder="未命名作品"
                          onChange={(event) => updateSelected({ title: event.target.value })}
                        />
                      </div>
                      <div className="ex-field-pair">
                        <label className="ex-field">
                          <span className="ex-field-label">作者</span>
                          <input
                            className="input"
                            value={selected.artist ?? ''}
                            maxLength={40}
                            placeholder="—"
                            onChange={(event) => updateSelected({ artist: event.target.value })}
                          />
                        </label>
                        <label className="ex-field">
                          <span className="ex-field-label">年代</span>
                          <input
                            className="input"
                            value={selected.year ?? ''}
                            maxLength={20}
                            placeholder="—"
                            onChange={(event) => updateSelected({ year: event.target.value })}
                          />
                        </label>
                      </div>
                      <div className="ex-field">
                        <span className="ex-field-label">作品介绍</span>
                        <textarea
                          className="input ex-textarea"
                          rows={3}
                          value={selected.description ?? ''}
                          maxLength={400}
                          placeholder="写给这件作品的一段话，参观时会显示在作品说明里"
                          onChange={(event) => updateSelected({ description: event.target.value })}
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

            {spotlightItem && spotlightMeta
              ? (() => {
                  const photo = photoMap.get(spotlightItem.photoId);
                  return (
                    <div className="ex-spotlight" onClick={closeSpotlight}>
                      <button className="ex-spotlight-close" aria-label="关闭" onClick={closeSpotlight}>
                        ×
                      </button>
                      <div className="ex-spotlight-inner" onClick={(event) => event.stopPropagation()}>
                        {photo ? <img src={thumbUrl(photo, '1600')} alt={photo.originalName} /> : null}
                        <div className="ex-spotlight-bar">
                          <div className="ex-spotlight-label">
                            <p>{spotlightMeta.title}</p>
                            <span>
                              {FRAME_PRESETS[spotlightItem.frame].label}
                              {spotlightWall ? ` · ${spotlightWall.name}` : ''}
                            </span>
                          </div>
                          <div className="ex-spotlight-actions">
                            <button
                              className={`ex-fav-btn ${spotlightFavorited ? 'is-on' : ''}`}
                              aria-pressed={spotlightFavorited}
                              onClick={toggleSpotlightFavorite}
                            >
                              {spotlightFavorited ? '已收藏' : '收藏'}
                            </button>
                            <button className="ex-info-btn" onClick={() => setInfoOpen((prev) => !prev)}>
                              作品说明
                            </button>
                          </div>
                        </div>
                        {infoOpen ? (
                          <div className="ex-art-info">
                            <button
                              className="ex-art-info-close"
                              aria-label="收起作品说明"
                              onClick={() => setInfoOpen(false)}
                            >
                              ×
                            </button>
                            <p className="ex-art-info-title">{spotlightMeta.title}</p>
                            <dl className="ex-art-info-meta">
                              <div>
                                <dt>作者</dt>
                                <dd>{spotlightMeta.artist}</dd>
                              </div>
                              <div>
                                <dt>年代</dt>
                                <dd>{spotlightMeta.year}</dd>
                              </div>
                            </dl>
                            <p className="ex-art-info-desc">{spotlightMeta.description}</p>
                          </div>
                        ) : null}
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
