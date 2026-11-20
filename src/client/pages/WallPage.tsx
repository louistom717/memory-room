import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, photoThumbUrlById, thumbUrl } from '../api.ts';
import type { WallPayload } from '../api.ts';
import { useApp } from '../state.ts';
import ColorPicker from '../components/ColorPicker.tsx';
import FontPicker from '../components/FontPicker.tsx';
import { StickerShelf } from '../components/StickerShelf.tsx';
import { fontStack } from '../../shared/fonts.ts';
import {
  PAPER_COLORS,
  WALLPAPERS,
  WALLPAPER_KEYS,
  WALL_MAX_SCALE,
  WALL_MIN_SCALE,
  WALL_NOTE_BASE,
  WALL_PAN_START_PX,
  WALL_POLAROID_BASE,
  WALL_STICKER_BASE,
  clampTilt,
  clampWallScale,
  clampWallShape,
  inkForPaper,
  nextWallPlacement,
  normalizeCustomPapers,
  normalizeWallPoint,
  normalizeWallpaper,
  panWallView,
  patchWallNote,
  polaroidShapeFor,
  resizeWallShape,
  upsertWallNote,
  wallBackdropVars,
  wallDisplayName,
  zBottom,
  zTop,
  zoomWallView,
} from '../../shared/wall.ts';
import type { WallNotePatch, WallView } from '../../shared/wall.ts';
import type { Note, Photo, Sticker, Wall, WallItem } from '../../shared/types.ts';
import '../styles/wall.css';

function todayMonthDay(): { month: number; day: number } {
  const now = new Date();
  return { month: now.getMonth() + 1, day: now.getDate() };
}

interface WallSaveDraft {
  wallId: string;
  items: WallItem[];
  wallpaper: string;
  backgroundImage: string | null;
  customPapers: string[];
  customWallpapers: string[];
}

export default function WallPage() {
  const { toast, openDrawer } = useApp();
  const queryClient = useQueryClient();
  const wallQuery = useQuery({ queryKey: ['wall'], queryFn: api.wall });
  // 墙上贴纸要按 id 取图；与贴纸库面板共用同一份缓存
  const stickerQuery = useQuery({ queryKey: ['stickers'], queryFn: api.stickers });
  const stickerMap = useMemo(
    () => new Map((stickerQuery.data?.items ?? []).map((sticker) => [sticker.id, sticker])),
    [stickerQuery.data],
  );

  const [walls, setWalls] = useState<Wall[]>([]);
  const [currentWallId, setCurrentWallId] = useState('');
  const [items, setItems] = useState<WallItem[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [wallpaper, setWallpaper] = useState<string>('cork');
  const [backgroundImage, setBackgroundImage] = useState<string | null>(null);
  const [customPapers, setCustomPapers] = useState<string[]>([]);
  const [customWallpapers, setCustomWallpapers] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [shelfOpen, setShelfOpen] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [draftColor, setDraftColor] = useState(PAPER_COLORS[0].value);
  const [draftPaperImage, setDraftPaperImage] = useState<string | null>(null);
  const [draftReminder, setDraftReminder] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [view, setView] = useState<WallView>({ zoom: 1, panX: 0, panY: 0 });
  const [panning, setPanning] = useState(false);
  const [editing, setEditing] = useState<{ noteId: string; seq: number } | null>(null);

  const wallRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<WallView>(view);
  // 刚拖动过背景墙时，随后的 click 不再当成“点空白取消选中”
  const pannedRef = useRef(false);
  const noteEditorRef = useRef<HTMLTextAreaElement>(null);
  const itemsRef = useRef<WallItem[]>([]);
  const wallpaperRef = useRef<string>(wallpaper);
  const backgroundRef = useRef<string | null>(null);
  const customPapersRef = useRef<string[]>([]);
  const customWallpapersRef = useRef<string[]>([]);
  const wallsRef = useRef<Wall[]>([]);
  const currentWallIdRef = useRef('');
  const pendingRef = useRef<WallSaveDraft | null>(null);
  const saveTimer = useRef<number | null>(null);
  const savingRef = useRef(false);
  const noteTimers = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  // 滚轮缩放背景墙。用原生监听以便 preventDefault，页面不会跟着滚。
  useEffect(() => {
    const canvas = wallRef.current;
    if (!canvas) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const focusX = event.clientX - rect.left;
      const focusY = event.clientY - rect.top;
      const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
      setView((prev) => zoomWallView(prev, prev.zoom * factor, focusX, focusY));
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, []);

  const loadWall = useCallback((wall: Wall) => {
    setItems(wall.items);
    itemsRef.current = wall.items;
    setWallpaper(normalizeWallpaper(wall.wallpaper));
    wallpaperRef.current = normalizeWallpaper(wall.wallpaper);
    setBackgroundImage(wall.backgroundImage ?? null);
    backgroundRef.current = wall.backgroundImage ?? null;
    setCustomPapers(normalizeCustomPapers(wall.customPapers));
    customPapersRef.current = normalizeCustomPapers(wall.customPapers);
    setCustomWallpapers(wall.customWallpapers ?? []);
    customWallpapersRef.current = wall.customWallpapers ?? [];
    setSelectedId(null);
  }, []);

  useEffect(() => {
    if (!wallQuery.data) return;
    // 有未落盘的改动时不回灌服务端数据，避免把正在拖动的结果冲掉
    if (saveTimer.current || savingRef.current) return;
    setWalls(wallQuery.data.walls);
    wallsRef.current = wallQuery.data.walls;
    setCurrentWallId(wallQuery.data.currentWallId);
    currentWallIdRef.current = wallQuery.data.currentWallId;
    loadWall(wallQuery.data.wall);
  }, [wallQuery.data, loadWall]);

  // 随笔只在首次进入时从服务端回填；之后由新建/编辑直接维护，
  // 避免拖动保存刷新 wall 数据时把刚写好的便签冲成“随笔被删掉了”。
  const notesHydrated = useRef(false);
  useEffect(() => {
    if (!wallQuery.data || notesHydrated.current) return;
    notesHydrated.current = true;
    setNotes(wallQuery.data.notes);
  }, [wallQuery.data]);

  const polaroidIds = useMemo(
    () => [...new Set(items.filter((item) => item.type === 'polaroid').map((item) => item.photoId))],
    [items],
  );
  const polaroidPhotosQuery = useQuery({
    queryKey: ['photos', 'wall-polaroids', polaroidIds],
    queryFn: () => api.photosByIds(polaroidIds),
    enabled: polaroidIds.length > 0,
  });

  const photoMap = useMemo(() => {
    const map = new Map<string, Photo>();
    for (const photo of polaroidPhotosQuery.data?.items ?? []) map.set(photo.id, photo);
    return map;
  }, [polaroidPhotosQuery.data]);

  const noteMap = useMemo(() => new Map(notes.map((note) => [note.id, note])), [notes]);

  const flush = useCallback(async () => {
    if (saveTimer.current) {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const next = pendingRef.current;
    if (!next) return;
    pendingRef.current = null;
    savingRef.current = true;
    setSaving(true);
    try {
      const saved = await api.saveWall(next.wallId, {
        items: next.items,
        wallpaper: next.wallpaper,
        backgroundImage: next.backgroundImage,
        customPapers: next.customPapers,
        customWallpapers: next.customWallpapers,
      });
      setWalls(saved.walls);
      wallsRef.current = saved.walls;
      queryClient.setQueryData<WallPayload>(['wall'], saved);
      setSavedAt(new Date().toLocaleTimeString('zh-CN', { hour12: false }));
    } catch (err) {
      pendingRef.current = next;
      toast((err as ApiError).message, 'error');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [queryClient, toast]);

  const queueSave = useCallback(
    (patch: Partial<WallSaveDraft> = {}) => {
      if (!currentWallIdRef.current) return;
      pendingRef.current = {
        wallId: currentWallIdRef.current,
        items: patch.items ?? itemsRef.current,
        wallpaper: patch.wallpaper ?? wallpaperRef.current,
        backgroundImage: patch.backgroundImage !== undefined ? patch.backgroundImage : backgroundRef.current,
        customPapers: patch.customPapers ?? customPapersRef.current,
        customWallpapers: patch.customWallpapers ?? customWallpapersRef.current,
      };
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => {
        void flush();
      }, 400);
    },
    [flush],
  );

  useEffect(() => {
    wallpaperRef.current = wallpaper;
  }, [wallpaper]);

  useEffect(() => {
    backgroundRef.current = backgroundImage;
  }, [backgroundImage]);

  useEffect(() => {
    customPapersRef.current = customPapers;
  }, [customPapers]);

  useEffect(() => {
    customWallpapersRef.current = customWallpapers;
  }, [customWallpapers]);

  useEffect(() => {
    currentWallIdRef.current = currentWallId;
  }, [currentWallId]);

  useEffect(() => {
    wallsRef.current = walls;
  }, [walls]);

  useEffect(
    () => () => {
      if (saveTimer.current) {
        window.clearTimeout(saveTimer.current);
        saveTimer.current = null;
      }
      const pending = pendingRef.current;
      if (pending) {
        void api
          .saveWall(pending.wallId, {
            items: pending.items,
            wallpaper: pending.wallpaper,
            backgroundImage: pending.backgroundImage,
            customPapers: pending.customPapers,
            customWallpapers: pending.customWallpapers,
          })
          .catch(() => undefined);
        pendingRef.current = null;
      }
    },
    [],
  );

  const mutateItems = useCallback(
    (updater: (prev: WallItem[]) => WallItem[]) => {
      setItems((prev) => {
        const next = updater(prev);
        itemsRef.current = next;
        queueSave({ items: next });
        return next;
      });
    },
    [queueSave],
  );

  const addItem = useCallback(
    (
      draft:
        | { type: 'note'; noteId: string; paperColor: string; paperImage?: string | null }
        | {
            type: 'polaroid';
            photoId: string;
            noteId: null;
            caption: string;
            width?: number;
            height?: number;
          }
        | { type: 'sticker'; stickerId: string; width: number; height: number },
    ) => {
      const spot = nextWallPlacement(itemsRef.current);
      const item = {
        ...draft,
        id: crypto.randomUUID(),
        ...spot,
        zIndex: zTop(itemsRef.current) + 1,
      } as WallItem;
      mutateItems((prev) => [...prev, item]);
      setSelectedId(item.id);
      return item;
    },
    [mutateItems],
  );

  const createNote = async () => {
    const text = draftText.trim();
    if (!text) return;
    try {
      const { month, day } = todayMonthDay();
      const note = await api.createNote({
        text,
        sourceModule: 'wall',
        calendarReminder: draftReminder ? { enabled: true, month, day } : undefined,
      });
      setNotes((prev) => upsertWallNote(prev, note));
      // 同步进 wall 查询缓存：离开再回来或页面重新挂载时，刚写的便签不会缺失
      queryClient.setQueryData<WallPayload>(['wall'], (old) =>
        old ? { ...old, notes: upsertWallNote(old.notes, note) } : old,
      );
      addItem({ type: 'note', noteId: note.id, paperColor: draftColor, paperImage: draftPaperImage });
      setComposerOpen(false);
      setDraftText('');
      setDraftReminder(false);
      setDraftColor(PAPER_COLORS[0].value);
      setDraftPaperImage(null);
      toast(draftReminder ? '便签贴好了，日历里会有这条提醒' : '便签贴好了');
    } catch (err) {
      toast((err as ApiError).message, 'error');
    }
  };

  const addPolaroid = () => {
    openDrawer({
      mode: 'select',
      multiple: false,
      title: '选一张照片做拍立得',
      sourceModule: 'wall',
      onConfirm: (photos) => {
        const photo = photos[0];
        if (!photo) return;
        addItem({
          type: 'polaroid',
          photoId: photo.id,
          noteId: null,
          caption: '',
          ...polaroidShapeFor(photo.width, photo.height),
        });
        toast('拍立得贴好了，可以写一行字');
      },
    });
  };

  const addStickerToWall = (sticker: Sticker) => {
    addItem({
      type: 'sticker',
      stickerId: sticker.id,
      width: 1,
      // 按贴纸原比例初始化，贴上去不会被拉变形
      height: clampWallShape(sticker.height / sticker.width),
    });
    setShelfOpen(false);
    toast(`「${sticker.name}」贴上墙了`);
  };

  const queueNoteSave = (note: Note) => {
    const existing = noteTimers.current.get(note.id);
    if (existing) window.clearTimeout(existing);
    const timer = window.setTimeout(() => {
      noteTimers.current.delete(note.id);
      void api
        .updateNote(note.id, {
          text: note.text,
          calendarReminder: note.calendarReminder ?? null,
          fontFamily: note.fontFamily ?? null,
          bold: Boolean(note.bold),
        })
        .catch((err) => toast((err as ApiError).message, 'error'));
    }, 600);
    noteTimers.current.set(note.id, timer);
  };

  const updateNoteLocal = (noteId: string, patch: WallNotePatch) => {
    const current = notes.find((note) => note.id === noteId);
    if (!current) return;
    const timestamp = new Date().toISOString();
    const next = { ...current, ...patch, updatedAt: timestamp };
    setNotes((prev) => patchWallNote(prev, noteId, patch, timestamp));
    queueNoteSave(next);
  };

  const beginDrag = (event: ReactPointerEvent<HTMLElement>, item: WallItem) => {
    event.stopPropagation();
    if (event.button !== 0) return;
    setSelectedId(item.id);
    const rect = wallRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const zoom = viewRef.current.zoom || 1;
    const startX = event.clientX;
    const startY = event.clientY;
    const originX = item.x;
    const originY = item.y;
    let moved = false;

    const onMove = (moveEvent: PointerEvent) => {
      const dx = (moveEvent.clientX - startX) / (rect.width * zoom);
      const dy = (moveEvent.clientY - startY) / (rect.height * zoom);
      if (!moved && Math.hypot(dx * rect.width * zoom, dy * rect.height * zoom) < 3) return;
      moved = true;
      setItems((prev) => {
        const next = prev.map((entry) =>
          entry.id === item.id
            ? {
                ...entry,
                x: normalizeWallPoint(originX + dx),
                y: normalizeWallPoint(originY + dy),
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
      if (moved) queueSave({ items: itemsRef.current });
      else if (item.type === 'note') setEditing({ noteId: item.id, seq: Date.now() });
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // 拖动右下角把手改变纸张 / 相纸宽高；缩放后按当前比例换算位移。
  const beginResize = (event: ReactPointerEvent<HTMLElement>, item: WallItem) => {
    event.stopPropagation();
    if (event.button !== 0) return;
    setSelectedId(item.id);
    const zoom = viewRef.current.zoom || 1;
    const base =
      item.type === 'polaroid'
        ? WALL_POLAROID_BASE
        : item.type === 'sticker'
          ? WALL_STICKER_BASE
          : WALL_NOTE_BASE;
    const unit = base * (item.scale || 1) * zoom;
    if (unit <= 0) return;
    const startX = event.clientX;
    const startY = event.clientY;
    const originWidth = item.width ?? 1;
    const originHeight = item.height ?? 1;
    let moved = false;

    const onMove = (moveEvent: PointerEvent) => {
      const dx = (moveEvent.clientX - startX) / unit;
      const dy = (moveEvent.clientY - startY) / unit;
      if (!moved && Math.hypot(dx * unit, dy * unit) < 3) return;
      moved = true;
      const shaped = resizeWallShape(originWidth, originHeight, dx, dy);
      setItems((prev) => {
        const next = prev.map((entry) => {
          if (entry.id !== item.id) return entry;
          if (entry.type === 'note' && item.type === 'note') {
            return { ...entry, width: shaped.width, height: shaped.height };
          }
          if (entry.type === 'polaroid' && item.type === 'polaroid') {
            return { ...entry, width: shaped.width, height: shaped.height };
          }
          if (entry.type === 'sticker' && item.type === 'sticker') {
            return { ...entry, width: shaped.width, height: shaped.height };
          }
          return entry;
        });
        itemsRef.current = next;
        return next;
      });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (moved) queueSave({ items: itemsRef.current });
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // 在墙面空白处按住拖动即平移整面墙；移动超过阈值立刻响应，不再等长按。
  const beginCanvasPan = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    if (event.target !== event.currentTarget) return;
    const startX = event.clientX;
    const startY = event.clientY;
    const origin = { ...viewRef.current };
    let dragging = false;
    let frame = 0;
    let latest = { dx: 0, dy: 0 };

    // 平移量合并到一帧里更新，指针事件再密也只渲染一次
    const paint = () => {
      frame = 0;
      setView(panWallView(origin, latest.dx, latest.dy));
    };

    const finish = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      if (frame) {
        window.cancelAnimationFrame(frame);
        frame = 0;
        paint();
      }
      if (dragging) {
        setPanning(false);
        pannedRef.current = true;
      }
    };

    const onMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      if (!dragging) {
        if (Math.hypot(dx, dy) < WALL_PAN_START_PX) return;
        dragging = true;
        setPanning(true);
      }
      latest = { dx, dy };
      if (!frame) frame = window.requestAnimationFrame(paint);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  };

  const resetView = () => setView({ zoom: 1, panX: 0, panY: 0 });

  const selected = items.find((item) => item.id === selectedId) ?? null;
  const selectedNote = selected?.type === 'note' ? noteMap.get(selected.noteId) : undefined;
  const selectedPhoto = selected?.type === 'polaroid' ? photoMap.get(selected.photoId) : undefined;

  // 单击便签（没有拖动）后，把焦点放进右侧信息栏的正文框，直接改内容。
  useEffect(() => {
    if (!editing) return;
    if (selected?.type !== 'note' || selected.noteId !== editing.noteId) return;
    const editor = noteEditorRef.current;
    if (!editor) return;
    editor.focus();
    editor.setSelectionRange(editor.value.length, editor.value.length);
  }, [editing, selected]);

  const updateSelected = (patch: Partial<WallItem>) => {
    if (!selected) return;
    mutateItems((prev) => prev.map((item) => (item.id === selected.id ? ({ ...item, ...patch } as WallItem) : item)));
  };

  const removeSelected = () => {
    if (!selected) return;
    mutateItems((prev) => prev.filter((item) => item.id !== selected.id));
    setSelectedId(null);
    setMenuOpen(false);
    toast(selected.type === 'note' ? '便签已从墙上取下，随笔仍留在数据里' : '拍立得已从墙上取下');
  };

  const raise = () => {
    if (!selected) return;
    updateSelected({ zIndex: zTop(itemsRef.current) + 1 });
  };

  const lower = () => {
    if (!selected) return;
    updateSelected({ zIndex: zBottom(itemsRef.current) - 1 });
  };

  const switchWall = async (wallId: string) => {
    if (wallId === currentWallIdRef.current) return;
    await flush();
    const target = wallsRef.current.find((wall) => wall.wallId === wallId);
    if (!target) return;
    setCurrentWallId(wallId);
    currentWallIdRef.current = wallId;
    loadWall(target);
    try {
      const saved = await api.selectWall(wallId);
      setWalls(saved.walls);
      wallsRef.current = saved.walls;
      queryClient.setQueryData<WallPayload>(['wall'], saved);
    } catch (err) {
      toast((err as ApiError).message, 'error');
    }
  };

  const addWall = async () => {
    await flush();
    try {
      const saved = await api.createWall();
      setWalls(saved.walls);
      wallsRef.current = saved.walls;
      setCurrentWallId(saved.currentWallId);
      currentWallIdRef.current = saved.currentWallId;
      loadWall(saved.wall);
      queryClient.setQueryData<WallPayload>(['wall'], saved);
      toast('新墙面空出来了，随便贴');
    } catch (err) {
      toast((err as ApiError).message, 'error');
    }
  };

  const removeWall = async (wallId: string) => {
    if (wallsRef.current.length <= 1) {
      toast('最后一面墙不能删除', 'error');
      return;
    }
    const wall = wallsRef.current.find((entry) => entry.wallId === wallId);
    const index = wallsRef.current.findIndex((entry) => entry.wallId === wallId);
    if (!wall || !window.confirm(`删除${wallDisplayName(wall, index)}？墙上的便签会一起移除，随笔还在。`)) return;
    await flush();
    try {
      const saved = await api.deleteWall(wallId);
      setWalls(saved.walls);
      wallsRef.current = saved.walls;
      setCurrentWallId(saved.currentWallId);
      currentWallIdRef.current = saved.currentWallId;
      loadWall(saved.wall);
      queryClient.setQueryData<WallPayload>(['wall'], saved);
      toast('墙面已删除');
    } catch (err) {
      toast((err as ApiError).message, 'error');
    }
  };

  const chooseBackground = () => {
    openDrawer({
      mode: 'select',
      multiple: false,
      title: '选一张照片做背景板（也可以先在照片库里导入）',
      sourceModule: 'wall',
      onConfirm: (photos) => {
        const photo = photos[0];
        if (!photo) return;
        const next = Array.from(new Set([...customWallpapersRef.current, photo.id]));
        setCustomWallpapers(next);
        customWallpapersRef.current = next;
        setBackgroundImage(photo.id);
        backgroundRef.current = photo.id;
        queueSave({ customWallpapers: next, backgroundImage: photo.id });
        toast('墙纸已加入这面墙');
      },
    });
  };

  const useCustomWallpaper = (photoId: string) => {
    setBackgroundImage(photoId);
    backgroundRef.current = photoId;
    queueSave({ backgroundImage: photoId });
  };

  const removeCustomWallpaper = (photoId: string) => {
    const next = customWallpapersRef.current.filter((entry) => entry !== photoId);
    setCustomWallpapers(next);
    customWallpapersRef.current = next;
    if (backgroundImage === photoId) {
      setBackgroundImage(null);
      backgroundRef.current = null;
      queueSave({ customWallpapers: next, backgroundImage: null });
    } else {
      queueSave({ customWallpapers: next });
    }
  };

  const changeWallpaper = (key: string) => {
    setWallpaper(key);
    setBackgroundImage(null);
    // 选内置墙纸即收起自定义背景板
    queueSave({ wallpaper: key, backgroundImage: null });
  };

  const clearBackground = () => {
    setBackgroundImage(null);
    queueSave({ backgroundImage: null });
    toast('换回内置墙纸');
  };

  const addCustomPaper = () => {
    openDrawer({
      mode: 'select',
      multiple: false,
      title: '选一张照片做便签纸（也可以先在照片库里导入）',
      sourceModule: 'wall',
      onConfirm: (photos) => {
        const photo = photos[0];
        if (!photo) return;
        const next = normalizeCustomPapers([...customPapersRef.current, photo.id]);
        setCustomPapers(next);
        queueSave({ customPapers: next });
        if (selected?.type === 'note') {
          updateSelected({ paperImage: photo.id } as Partial<WallItem>);
        } else {
          setDraftPaperImage(photo.id);
          setComposerOpen(true);
        }
        toast('便签纸已加入自定义，和内置纸色一起可选');
      },
    });
  };

  const swapPhoto = () => {
    if (!selected || selected.type !== 'polaroid') return;
    const currentId = selected.id;
    openDrawer({
      mode: 'select',
      multiple: false,
      title: '换一张照片',
      selected: [selected.photoId],
      sourceModule: 'wall',
      onConfirm: (photos) => {
        const photo = photos[0];
        if (!photo) return;
        mutateItems((prev) =>
          prev.map((item) =>
            item.id === currentId && item.type === 'polaroid' ? { ...item, photoId: photo.id } : item,
          ),
        );
        setSelectedId(currentId);
      },
    });
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (composerOpen) {
        setComposerOpen(false);
        return;
      }
      if (menuOpen) {
        setMenuOpen(false);
        return;
      }
      setSelectedId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [composerOpen, menuOpen]);

  return (
    <div className="wall-page">
      <div className="wall-inner">
        <header className="wall-head">
          <div className="wall-head-text">
            <Link to="/" className="wall-back">
              ← 回首页
            </Link>
            <h1>随心贴</h1>
            <p>一面可以随便贴东西的墙。便签、拍立得，想到什么贴什么。</p>
          </div>
          <div className="wall-head-actions">
            <div className="wall-save-state">
              {saving ? '保存中…' : savedAt ? `已保存 ${savedAt}` : '改动会自动保存'}
            </div>
            <button className="wall-add-btn" onClick={() => setMenuOpen((open) => !open)}>
              ＋ 贴一张
            </button>
            <button className="wall-add-btn" onClick={() => setShelfOpen(true)}>
              贴纸库
            </button>
            {menuOpen ? (
              <div className="wall-menu">
                <button
                  onClick={() => {
                    setMenuOpen(false);
                    setComposerOpen(true);
                  }}
                >
                  贴一张便签
                </button>
                <button
                  onClick={() => {
                    setMenuOpen(false);
                    addPolaroid();
                  }}
                >
                  贴一张拍立得
                </button>
              </div>
            ) : null}
          </div>
        </header>

        <div className="wall-tabs" role="tablist" aria-label="墙面">
          {walls.map((entry, index) => (
            <div className={`wall-tab ${entry.wallId === currentWallId ? 'is-active' : ''}`} key={entry.wallId}>
              <button
                className="wall-tab-name"
                role="tab"
                aria-selected={entry.wallId === currentWallId}
                onClick={() => void switchWall(entry.wallId)}
              >
                {wallDisplayName(entry, index)}
              </button>
              <button
                className="wall-tab-close"
                aria-label={`删除${wallDisplayName(entry, index)}`}
                title={walls.length <= 1 ? '最后一面墙不能删除' : '删除这面墙'}
                disabled={walls.length <= 1}
                onClick={() => void removeWall(entry.wallId)}
              >
                ×
              </button>
            </div>
          ))}
          <button className="wall-tab-add" onClick={() => void addWall()}>
            ＋ 新墙面
          </button>
        </div>

        <div className="wall-wallpapers">
          {WALLPAPER_KEYS.map((key) => (
            <button
              key={key}
              className={`wall-paper-chip ${!backgroundImage && wallpaper === key ? 'is-active' : ''}`}
              title={WALLPAPERS[key].hint}
              onClick={() => changeWallpaper(key)}
            >
              <span className={`wall-paper-dot swatch-${key}`} />
              {WALLPAPERS[key].label}
            </button>
          ))}
          {customWallpapers.map((photoId) => (
            <span className="wall-paper-custom" key={photoId}>
              <button
                className={`wall-paper-chip ${backgroundImage === photoId ? 'is-active' : ''}`}
                title="使用这张自定义墙纸"
                onClick={() => useCustomWallpaper(photoId)}
              >
                <span
                  className="wall-paper-dot swatch-custom"
                  style={{ backgroundImage: `url("${photoThumbUrlById(photoId, '240')}")` }}
                />
                自定义墙纸
              </button>
              <button
                className="wall-paper-remove"
                aria-label="删除这张自定义墙纸"
                title="从这面墙移除"
                onClick={() => removeCustomWallpaper(photoId)}
              >
                ×
              </button>
            </span>
          ))}
          <button
            className="wall-paper-chip wall-paper-add"
            title="从照片库选一张图片做整面背景板，也可以先导入"
            onClick={chooseBackground}
          >
            ＋ 墙纸
          </button>
          {backgroundImage ? (
            <button className="wall-paper-chip is-reset" onClick={clearBackground}>
              换回墙纸
            </button>
          ) : null}
        </div>

        <div className="wall-stage">
          <div
            className={`wall-canvas wallpaper-${wallpaper} ${backgroundImage ? 'has-custom-bg' : ''} ${
              panning ? 'is-panning' : ''
            }`}
            ref={wallRef}
            style={{
              ...wallBackdropVars(view),
              ...(backgroundImage
                ? { '--wall-bg-image': `url("${photoThumbUrlById(backgroundImage, '1600')}")` }
                : {}),
            } as CSSProperties}
            onPointerDown={beginCanvasPan}
            onClick={(event) => {
              if (pannedRef.current) {
                pannedRef.current = false;
                return;
              }
              if (event.target === event.currentTarget) setSelectedId(null);
            }}
          >
            {items.length === 0 ? (
              <div className="wall-empty">
                <p>墙上还什么都没有</p>
                <span>点右上角「＋ 贴一张」，先贴张便签试试</span>
              </div>
            ) : null}

            <div
              className="wall-world"
              style={{
                transform: `translate(${view.panX}px, ${view.panY}px) scale(${view.zoom})`,
              }}
            >
              {[...items]
                .sort((a, b) => a.zIndex - b.zIndex)
                .map((item) => {
                  if (item.type === 'note') {
                    const note = noteMap.get(item.noteId);
                    const ink = inkForPaper(item.paperColor);
                    return (
                      <figure
                        key={item.id}
                        className={`wall-note ${selectedId === item.id ? 'is-selected' : ''}`}
                        style={{
                          left: `${item.x * 100}%`,
                          top: `${item.y * 100}%`,
                          width: `${WALL_NOTE_BASE * item.scale * (item.width ?? 1)}px`,
                          height: `${WALL_NOTE_BASE * item.scale * (item.height ?? 1)}px`,
                          backgroundColor: item.paperColor,
                          color: ink,
                          fontFamily: note?.fontFamily ? fontStack(note.fontFamily) : undefined,
                          fontWeight: note?.bold ? 700 : undefined,
                          transform: `translate(-50%, -50%) rotate(${item.rotation}deg)`,
                          zIndex: item.zIndex,
                        }}
                        onPointerDown={(event) => beginDrag(event, item)}
                      >
                        {item.paperImage ? (
                          <span
                            className="wall-note-paper"
                            style={{ backgroundImage: `url("${photoThumbUrlById(item.paperImage)}")` }}
                          />
                        ) : null}
                        <span className="wall-note-text">
                          {note?.text ?? '这张便签的随笔被删掉了'}
                        </span>
                        {note?.calendarReminder?.enabled ? <span className="wall-note-mark">记入日历</span> : null}
                        <span
                          className="wall-note-resize"
                          title="拖动改变便签形状"
                          onPointerDown={(event) => beginResize(event, item)}
                        />
                      </figure>
                    );
                  }
                  if (item.type === 'sticker') {
                    const sticker = stickerMap.get(item.stickerId);
                    // 贴纸在库里被删掉时，墙面上的这一处直接不渲染，不会留坏图
                    if (!sticker) return null;
                    return (
                      <figure
                        key={item.id}
                        className={`wall-sticker ${selectedId === item.id ? 'is-selected' : ''}`}
                        style={{
                          left: `${item.x * 100}%`,
                          top: `${item.y * 100}%`,
                          width: `${WALL_STICKER_BASE * item.scale * (item.width ?? 1)}px`,
                          height: `${WALL_STICKER_BASE * item.scale * (item.height ?? 1)}px`,
                          transform: `translate(-50%, -50%) rotate(${item.rotation}deg)`,
                          zIndex: item.zIndex,
                        }}
                        onPointerDown={(event) => beginDrag(event, item)}
                      >
                        <img src={api.stickerUrl(sticker.id)} alt={sticker.name} draggable={false} />
                        <span
                          className="wall-sticker-resize"
                          title="拖动改变贴纸大小"
                          onPointerDown={(event) => beginResize(event, item)}
                        />
                      </figure>
                    );
                  }
                  const photo = photoMap.get(item.photoId);
                  return (
                    <figure
                      key={item.id}
                      className={`wall-polaroid ${selectedId === item.id ? 'is-selected' : ''}`}
                      style={{
                        left: `${item.x * 100}%`,
                        top: `${item.y * 100}%`,
                        width: `${WALL_POLAROID_BASE * item.scale * (item.width ?? 1)}px`,
                        height: `${WALL_POLAROID_BASE * item.scale * (item.height ?? 1)}px`,
                        transform: `translate(-50%, -50%) rotate(${item.rotation}deg)`,
                        zIndex: item.zIndex,
                      }}
                      onPointerDown={(event) => beginDrag(event, item)}
                    >
                      <div className="wall-polaroid-photo">
                        {photo ? <img src={thumbUrl(photo, '640')} alt={photo.originalName} draggable={false} /> : null}
                      </div>
                      <figcaption>{item.caption || (photo ? '写一行字…' : '照片不在了')}</figcaption>
                      <span
                        className="wall-polaroid-resize"
                        title="拖动改变相纸大小与形状"
                        onPointerDown={(event) => beginResize(event, item)}
                      />
                    </figure>
                  );
                })}
            </div>

            <div className="wall-view-tools">
              <span>{Math.round(view.zoom * 100)}%</span>
              {view.zoom !== 1 || view.panX !== 0 || view.panY !== 0 ? (
                <button onClick={resetView}>复位</button>
              ) : null}
            </div>

            <button
              className="wall-fab"
              onClick={(event) => {
                event.stopPropagation();
                setMenuOpen((open) => !open);
              }}
              aria-label="贴一张"
            >
              ＋
            </button>
          </div>

          <aside className="wall-inspector">
            {selected ? (
              <>
                <div className="wall-inspector-head">
                  <span>
                    {selected.type === 'note' ? '便签' : selected.type === 'sticker' ? '贴纸' : '拍立得'}
                  </span>
                  <button className="wall-text-btn" onClick={() => setSelectedId(null)}>
                    完成
                  </button>
                </div>

                {selected.type === 'note' && selectedNote ? (
                  <>
                    <label className="wall-field">
                      <span>写点什么</span>
                      <textarea
                        ref={noteEditorRef}
                        aria-label="便签内容"
                        value={selectedNote.text}
                        rows={4}
                        maxLength={400}
                        style={{
                          fontFamily: fontStack(selectedNote.fontFamily ?? 'serif'),
                          fontWeight: selectedNote.bold ? 700 : undefined,
                        }}
                        onChange={(event) => updateNoteLocal(selectedNote.id, { text: event.target.value })}
                      />
                    </label>
                    <div className="wall-field">
                      <span>字体</span>
                      <FontPicker
                        value={selectedNote.fontFamily ?? 'serif'}
                        onChange={(fontFamily) => updateNoteLocal(selectedNote.id, { fontFamily })}
                      />
                      <label className="wall-check">
                        <input
                          type="checkbox"
                          checked={Boolean(selectedNote.bold)}
                          onChange={(event) =>
                            updateNoteLocal(selectedNote.id, { bold: event.target.checked })
                          }
                        />
                        加粗
                      </label>
                    </div>
                    <div className="wall-field">
                      <span>纸色 / 自定义纸</span>
                      <div className="wall-swatches">
                        {PAPER_COLORS.map((color) => (
                          <button
                            key={color.value}
                            className={`wall-swatch ${
                              !selected.paperImage && selected.paperColor === color.value ? 'is-active' : ''
                            }`}
                            style={{ backgroundColor: color.value }}
                            title={color.label}
                            onClick={() =>
                              updateSelected({ paperColor: color.value, paperImage: null } as Partial<WallItem>)
                            }
                          />
                        ))}
                        {customPapers.map((id) => (
                          <button
                            key={id}
                            className={`wall-swatch is-image ${selected.paperImage === id ? 'is-active' : ''}`}
                            style={{ backgroundImage: `url("${photoThumbUrlById(id, '240')}")` }}
                            title="自定义便签纸"
                            onClick={() => updateSelected({ paperImage: id } as Partial<WallItem>)}
                          />
                        ))}
                        <button
                          className="wall-swatch wall-swatch-add"
                          title="导入一张便签纸图片"
                          onClick={addCustomPaper}
                        >
                          ＋
                        </button>
                      </div>
                      <ColorPicker
                        label="自定义纸色"
                        value={selected.paperColor}
                        onChange={(paperColor) =>
                          updateSelected({ paperColor, paperImage: null } as Partial<WallItem>)
                        }
                      />
                    </div>
                    <label className="wall-check">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedNote.calendarReminder?.enabled)}
                        onChange={(event) => {
                          const { month, day } = todayMonthDay();
                          updateNoteLocal(selectedNote.id, {
                            calendarReminder: event.target.checked
                              ? { enabled: true, month, day, repeatYearly: true }
                              : null,
                          });
                        }}
                      />
                      记入日历（每年今天提醒）
                    </label>
                  </>
                ) : null}

                {selected.type === 'polaroid' ? (
                  <>
                    <label className="wall-field">
                      <span>底部那行字</span>
                      <input
                        value={selected.caption}
                        maxLength={60}
                        placeholder="例如：夏天的风"
                        onChange={(event) => updateSelected({ caption: event.target.value } as Partial<WallItem>)}
                      />
                    </label>
                    <button className="wall-ghost-btn" onClick={swapPhoto}>
                      换一张照片
                    </button>
                    {selectedPhoto ? (
                      <p className="wall-hint">当前：{selectedPhoto.originalName}</p>
                    ) : (
                      <p className="wall-hint">照片已不在库里，换一张吧。</p>
                    )}
                  </>
                ) : null}

                <div className="wall-field">
                  <span>
                    大小 <em>{Math.round(selected.scale * 100)}%</em>
                  </span>
                  <input
                    type="range"
                    min={Math.round(WALL_MIN_SCALE * 100)}
                    max={Math.round(WALL_MAX_SCALE * 100)}
                    step={5}
                    value={Math.round(selected.scale * 100)}
                    onChange={(event) => updateSelected({ scale: clampWallScale(Number(event.target.value) / 100) })}
                  />
                </div>
                {selected.type === 'sticker' ? (
                  <div className="wall-field">
                    <span>
                      旋转 <em>{selected.rotation.toFixed(1)}°</em>
                    </span>
                    {/* 整圈 -180°～180°：滑杆内不绕回，避免拖到端点时跳变；落盘时由服务端归一化 */}
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      step={0.5}
                      value={selected.rotation}
                      onChange={(event) => updateSelected({ rotation: Number(event.target.value) })}
                    />
                  </div>
                ) : (
                  <div className="wall-field">
                    <span>
                      歪一点 <em>{selected.rotation.toFixed(1)}°</em>
                    </span>
                    <input
                      type="range"
                      min={-15}
                      max={15}
                      step={0.5}
                      value={selected.rotation}
                      onChange={(event) => updateSelected({ rotation: clampTilt(Number(event.target.value)) })}
                    />
                  </div>
                )}

                <div className="wall-layer-row">
                  <button className="wall-ghost-btn" onClick={raise}>
                    置于上层
                  </button>
                  <button className="wall-ghost-btn" onClick={lower}>
                    置于下层
                  </button>
                </div>
                <button className="wall-danger-btn" onClick={removeSelected}>
                  从墙上取下
                </button>
              </>
            ) : (
              <>
                <div className="wall-inspector-head">
                  <span>这面墙</span>
                </div>
                <p className="wall-hint">
                  点墙上的便签或拍立得可以改字、换纸色、缩放、倾斜、调层级；拖动就能换位置。
                </p>
                <p className="wall-hint">
                  拖动便签右下角的小把手可以改纸张形状；滚轮缩放墙面，在空白处按住拖动就能平移整面墙。
                </p>
                <p className="wall-hint">换墙纸不会挪动已经贴好的东西。</p>
                <div className="wall-stat">
                  <strong>{items.length}</strong>
                  <span>件东西贴在墙上</span>
                </div>
              </>
            )}
          </aside>
        </div>
      </div>

      {composerOpen ? (
        <div className="wall-modal-scrim" onClick={() => setComposerOpen(false)}>
          <div className="wall-composer" onClick={(event) => event.stopPropagation()}>
            <h2>贴一张便签</h2>
            <textarea
              autoFocus
              rows={4}
              maxLength={400}
              value={draftText}
              placeholder="今天想记下什么？"
              onChange={(event) => setDraftText(event.target.value)}
            />
            <div className="wall-field">
              <span>纸色 / 自定义纸</span>
              <div className="wall-swatches">
                {PAPER_COLORS.map((color) => (
                  <button
                    key={color.value}
                    className={`wall-swatch ${
                      !draftPaperImage && draftColor === color.value ? 'is-active' : ''
                    }`}
                    style={{ backgroundColor: color.value }}
                    title={color.label}
                    onClick={() => {
                      setDraftColor(color.value);
                      setDraftPaperImage(null);
                    }}
                  />
                ))}
                {customPapers.map((id) => (
                  <button
                    key={id}
                    className={`wall-swatch is-image ${draftPaperImage === id ? 'is-active' : ''}`}
                    style={{ backgroundImage: `url("${photoThumbUrlById(id, '240')}")` }}
                    title="自定义便签纸"
                    onClick={() => setDraftPaperImage(id)}
                  />
                ))}
                <button
                  className="wall-swatch wall-swatch-add"
                  title="导入一张便签纸图片"
                  onClick={addCustomPaper}
                >
                  ＋
                </button>
              </div>
            </div>
            <label className="wall-check">
              <input
                type="checkbox"
                checked={draftReminder}
                onChange={(event) => setDraftReminder(event.target.checked)}
              />
              记入日历（每年今天提醒）
            </label>
            <div className="wall-composer-actions">
              <button className="wall-ghost-btn" onClick={() => setComposerOpen(false)}>
                取消
              </button>
              <button className="wall-add-btn" disabled={!draftText.trim()} onClick={createNote}>
                贴到墙上
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <StickerShelf open={shelfOpen} onClose={() => setShelfOpen(false)} onPick={addStickerToWall} />
    </div>
  );
}
