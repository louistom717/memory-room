import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, photoThumbUrlById, thumbUrl } from '../api.ts';
import { buildMirrorWallpaperTile } from '../lib/wallTexture.ts';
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
  WALL_MAX_SHAPE_POINTS,
  WALL_NOTE_BASE,
  WALL_PAN_START_PX,
  WALL_PAPER_OPACITY_DEFAULT,
  WALL_POLAROID_BASE,
  WALL_POLAROID_CAPTION_DEFAULT_X,
  WALL_POLAROID_CAPTION_DEFAULT_Y,
  WALL_POLAROID_DATE_DEFAULT_X,
  WALL_POLAROID_DATE_DEFAULT_Y,
  WALL_POLAROID_DATE_FONTS,
  WALL_POLAROID_DATE_SIZE_MIN,
  WALL_POLAROID_DATE_SIZE_SLIDER_MAX,
  WALL_POLAROID_PAD_DEFAULT,
  WALL_POLAROID_PAD_MAX,
  WALL_POLAROID_TEXTURES,
  WALL_POLAROID_TEXTURE_LABELS,
  WALL_SHAPE_BASE,
  WALL_TEXT_BASE,
  WALL_TEXT_DEFAULT_COLOR,
  WALL_TEXT_DEFAULT_FONT_SIZE,
  WALL_TEXT_DEFAULT_HEIGHT,
  WALL_TEXT_DEFAULT_WIDTH,
  WALL_TEXT_MAX_LENGTH,
  WALL_TEXT_MIN_FONT_SIZE,
  WALL_TEXT_FONT_SIZE_SLIDER_MAX,
  WALL_SHAPE_FILL,
  WALL_SHAPE_STROKE,
  WALL_STICKER_BASE,
  WALL_DEFAULT_LINE_WIDTH,
  WALL_DEFAULT_SCALE,
  WALL_GRADIENT_DIRECTIONS,
  WALL_GRADIENT_DIRECTION_LABELS,
  WALL_GRADIENT_DEFAULT_TO,
  WALL_POLAROID_DATE_COLOR_DEFAULT,
  WALL_RESIZE_HANDLES,
  clampPaperOpacity,
  clampPolaroidDatePosition,
  clampWallLineWidth,
  clampWallShape,
  defaultShapeVertices,
  inkForPaper,
  isWallPolygonKind,
  keepWallSelection,
  moveShapeVertex,
  moveTrapezoidBase,
  nextWallName,
  nextWallPlacement,
  formatWallPolaroidDate,
  normalizeCustomPapers,
  normalizePolaroidCaptionSize,
  normalizePolaroidDateSize,
  normalizePolaroidPhotoPad,
  normalizePolaroidTexture,
  normalizeWallPoint,
  normalizeWallColor,
  normalizeWallGradient,
  normalizeWallPolaroidDate,
  normalizeWallTextFontSize,
  normalizeWallpaper,
  panWallView,
  patchWallNote,
  polaroidCaptionFontSize,
  polaroidDateFontSize,
  polaroidPhotoInsets,
  polaroidShapeFor,
  resizeWallShape,
  resizeWallPolaroidFromDrag,
  upsertWallNote,
  wallBackdropVars,
  wallDisplayName,
  wallGradientCss,
  wallPolaroidDateText,
  wallResizeCursor,
  wallViewportCenter,
  zBottom,
  zTop,
  zoomWallView,
} from '../../shared/wall.ts';
import type { WallNotePatch, WallResizeHandle, WallView } from '../../shared/wall.ts';
import type {
  Note,
  Photo,
  Sticker,
  Wall,
  WallGradientDirection,
  WallItem,
  WallPolaroidItem,
  WallShapeItem,
  WallShapeKind,
  WallTextGradient,
} from '../../shared/types.ts';
import '../styles/wall.css';

const SHAPE_LABELS: Record<WallShapeKind, string> = {
  rect: '矩形',
  circle: '圆形',
  arrow: '箭头',
  line: '直线',
  brush: '画笔',
  triangle: '三角形',
  quad: '四边形',
  trapezoid: '梯形',
};

/** 照片四周留白：四个方向各自独立，滑块直接改对应的那一条边 */
const POLAROID_PAD_FIELDS = [
  { key: 'photoPadTop', label: '上', fallback: WALL_POLAROID_PAD_DEFAULT.top },
  { key: 'photoPadRight', label: '右', fallback: WALL_POLAROID_PAD_DEFAULT.right },
  { key: 'photoPadBottom', label: '下', fallback: WALL_POLAROID_PAD_DEFAULT.bottom },
  { key: 'photoPadLeft', label: '左', fallback: WALL_POLAROID_PAD_DEFAULT.left },
] as const;

/** 图形用 SVG 绘制，缩放/旋转后仍是矢量，不会发虚或出现位图锯齿。 */
function ShapeGraphic({
  shape,
  strokeColor,
  fillColor,
  fillEnabled,
  lineWidth,
  lineStyle,
  points,
  vertices,
  width = 100,
  height = 100,
}: Pick<
  WallShapeItem,
  | 'shape'
  | 'strokeColor'
  | 'fillColor'
  | 'fillEnabled'
  | 'lineWidth'
  | 'lineStyle'
  | 'points'
  | 'vertices'
> & {
  width?: number;
  height?: number;
}) {
  // viewBox 与实际像素宽高一致，描边不会因为拉伸而一侧粗一侧细
  const w = Math.max(2, width);
  const h = Math.max(2, height);
  const stroke = Math.max(0.5, lineWidth);
  const pad = stroke / 2;
  // 虚线间隔跟随线宽，缩放后观感一致
  const dashArray = lineStyle === 'dashed' ? `${stroke * 4} ${stroke * 3}` : undefined;
  const fill =
    fillEnabled && shape !== 'arrow' && shape !== 'line' && shape !== 'brush' ? fillColor : 'none';
  const headLength = Math.min(w * 0.9, Math.min(w * 0.28, Math.max(10, h * 0.5)));
  const headHalf = Math.min(h * 0.32, headLength * 0.8);
  // 直线与画笔都走同一条轨迹；点坐标是相对包围盒的 0～100
  const trail =
    (shape === 'line' || shape === 'brush') && points && points.length >= 2
      ? points.map((point) => `${(point.x / 100) * w} ${(point.y / 100) * h}`).join(' L ')
      : null;
  // 三角形/四边形/梯形的顶点允许在框外，SVG 已设置 overflow: visible
  const polygon =
    isWallPolygonKind(shape) && vertices && vertices.length >= 3
      ? vertices.map((point) => `${(point.x / 100) * w} ${(point.y / 100) * h}`).join(' ')
      : null;
  return (
    <svg
      className="wall-shape-svg"
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      shapeRendering="geometricPrecision"
      aria-hidden="true"
    >
      {trail ? (
        <path
          d={`M ${trail}`}
          fill="none"
          stroke={strokeColor}
          strokeWidth={stroke}
          strokeDasharray={dashArray}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : polygon ? (
        <polygon
          points={polygon}
          fill={fill}
          stroke={strokeColor}
          strokeWidth={stroke}
          strokeDasharray={dashArray}
          strokeLinejoin="round"
        />
      ) : shape === 'rect' ? (
        <rect
          x={pad}
          y={pad}
          width={Math.max(0, w - stroke)}
          height={Math.max(0, h - stroke)}
          fill={fill}
          stroke={strokeColor}
          strokeWidth={stroke}
          strokeDasharray={dashArray}
        />
      ) : shape === 'circle' ? (
        <ellipse
          cx={w / 2}
          cy={h / 2}
          rx={Math.max(0, w / 2 - pad)}
          ry={Math.max(0, h / 2 - pad)}
          fill={fill}
          stroke={strokeColor}
          strokeWidth={stroke}
          strokeDasharray={dashArray}
        />
      ) : (
        <>
          <line
            x1={pad}
            y1={h / 2}
            x2={Math.max(pad, w - headLength * 0.8)}
            y2={h / 2}
            stroke={strokeColor}
            strokeWidth={stroke}
            strokeDasharray={dashArray}
            strokeLinecap="round"
          />
          <path
            d={`M ${w - pad} ${h / 2} L ${w - headLength} ${h / 2 - headHalf} L ${w - headLength} ${h / 2 + headHalf} Z`}
            fill={strokeColor}
          />
        </>
      )}
    </svg>
  );
}

function todayMonthDay(): { month: number; day: number } {
  const now = new Date();
  return { month: now.getMonth() + 1, day: now.getDate() };
}

/** 拍立得文字字号倍率：滑块覆盖常用范围，输入框可以直接放大到任意倍数。 */
function PolaroidSizeField({
  label,
  value,
  normalize,
  onChange,
}: {
  label: string;
  value?: number;
  normalize: (value: unknown) => number;
  onChange: (size: number) => void;
}) {
  const size = normalize(value);
  const [draft, setDraft] = useState(String(size));
  useEffect(() => {
    setDraft(String(size));
  }, [size]);
  const sliderMax = Math.max(WALL_POLAROID_DATE_SIZE_SLIDER_MAX, size);
  const commit = (raw: string) => {
    const next = normalize(raw);
    setDraft(String(next));
    if (next !== size) onChange(next);
  };
  return (
    <div className="wall-field">
      <span>
        {label}
        <em>{Math.round(size * 100)}%</em>
      </span>
      <div className="wall-date-size">
        <input
          type="range"
          min={WALL_POLAROID_DATE_SIZE_MIN}
          max={sliderMax}
          step={0.05}
          value={Math.min(size, sliderMax)}
          aria-label={`拖动调整${label}`}
          onChange={(event) => onChange(normalize(event.target.value))}
        />
        <input
          type="number"
          min={WALL_POLAROID_DATE_SIZE_MIN}
          step={0.1}
          value={draft}
          aria-label={`${label}倍率`}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={(event) => commit(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
        />
      </div>
    </div>
  );
}

/** 文本框字号：滑块覆盖常用范围，输入框可以继续放大，字号不设上限。 */
function WallTextSizeField({
  value,
  onChange,
}: {
  value?: number;
  onChange: (size: number) => void;
}) {
  const size = normalizeWallTextFontSize(value);
  const [draft, setDraft] = useState(String(size));
  useEffect(() => {
    setDraft(String(size));
  }, [size]);
  const sliderMax = Math.max(WALL_TEXT_FONT_SIZE_SLIDER_MAX, size);
  const commit = (raw: string) => {
    const next = normalizeWallTextFontSize(raw);
    setDraft(String(next));
    if (next !== size) onChange(next);
  };
  return (
    <div className="wall-field">
      <span>
        字号 <em>{size}</em>
      </span>
      <div className="wall-date-size">
        <input
          type="range"
          min={WALL_TEXT_MIN_FONT_SIZE}
          max={sliderMax}
          step={1}
          value={Math.min(Math.max(size, WALL_TEXT_MIN_FONT_SIZE), sliderMax)}
          aria-label="拖动调整字号"
          onChange={(event) => onChange(normalizeWallTextFontSize(event.target.value))}
        />
        <input
          type="number"
          min={1}
          step={1}
          value={draft}
          aria-label="文字字号"
          onChange={(event) => setDraft(event.target.value)}
          onBlur={(event) => commit(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
        />
      </div>
    </div>
  );
}

/** 颜色控件：纯色沿用选色盘；渐变把方向和两个色块收在同一块里，避免撑长面板。 */
function WallGradientColorField({
  label,
  color,
  gradient,
  fallbackColor = WALL_TEXT_DEFAULT_COLOR,
  onChange,
}: {
  label: string;
  color: string;
  gradient?: WallTextGradient;
  fallbackColor?: string;
  onChange: (patch: { color?: string; colorGradient?: WallTextGradient }) => void;
}) {
  const current = normalizeWallGradient(gradient);
  return (
    <div className="wall-field">
      <span>{label}</span>
      <select
        className="input wall-gradient-direction"
        aria-label={`${label}方向`}
        value={current?.direction ?? 'solid'}
        onChange={(event) => {
          const next = event.target.value;
          if (next === 'solid') {
            onChange({ colorGradient: undefined });
            return;
          }
          const from = normalizeWallColor(color) ?? fallbackColor;
          onChange({
            colorGradient: {
              from,
              to: WALL_GRADIENT_DEFAULT_TO,
              direction: next as WallGradientDirection,
            },
          });
        }}
      >
        <option value="solid">纯色</option>
        {WALL_GRADIENT_DIRECTIONS.map((direction) => (
          <option key={direction} value={direction}>
            {WALL_GRADIENT_DIRECTION_LABELS[direction]}
          </option>
        ))}
      </select>
      {current ? (
        <div className="wall-gradient-colors">
          <label className="wall-gradient-swatch">
            <span>起点色</span>
            <input
              type="color"
              aria-label="渐变起点色"
              value={current.from}
              onChange={(event) =>
                onChange({ colorGradient: { ...current, from: event.target.value } })
              }
            />
          </label>
          <label className="wall-gradient-swatch">
            <span>终点色</span>
            <input
              type="color"
              aria-label="渐变终点色"
              value={current.to}
              onChange={(event) =>
                onChange({ colorGradient: { ...current, to: event.target.value } })
              }
            />
          </label>
        </div>
      ) : (
        <ColorPicker
          label={label}
          value={color}
          onChange={(next) => onChange({ color: next })}
        />
      )}
    </div>
  );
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
  // 自定义墙纸的镜像瓦片（data URL）：拼好后平铺没有硬接缝
  const [wallpaperTile, setWallpaperTile] = useState<string | null>(null);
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
  const [tool, setTool] = useState<WallShapeKind | null>(null);
  const [toolMenuOpen, setToolMenuOpen] = useState(false);
  // 右键页签弹出的墙面菜单：坐标是视口坐标，菜单固定定位
  const [wallMenu, setWallMenu] = useState<{ x: number; y: number; wallId: string } | null>(null);
  // 正在拖拽绘制的图形预览（坐标是相对墙面的 0～1 比例）
  const [shapeDraft, setShapeDraft] = useState<{
    shape: WallShapeKind;
    left: number;
    top: number;
    width: number;
    height: number;
    points: { x: number; y: number }[];
    vertices?: { x: number; y: number }[];
  } | null>(null);
  // 被点中的多边形顶点，选中后高亮，便于继续拖动
  const [focusedVertex, setFocusedVertex] = useState<{ itemId: string; index: number } | null>(null);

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
    // 编辑设置会触发自动保存并回灌墙面数据；这里保留选中项，面板不会调完一项就消失
    setSelectedId((current) => keepWallSelection(current, wall.items));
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

  // 自定义墙纸先合成成 2×2 镜像瓦片再平铺，硬接缝消失；失败时回退原图
  useEffect(() => {
    // 换图时先撤掉上一张瓦片，避免短暂显示旧墙纸
    setWallpaperTile(null);
    if (!backgroundImage) return;
    let cancelled = false;
    buildMirrorWallpaperTile(photoThumbUrlById(backgroundImage, '1600'))
      .then((tile) => {
        if (!cancelled) setWallpaperTile(tile);
      })
      .catch(() => {
        if (!cancelled) setWallpaperTile(null);
      });
    return () => {
      cancelled = true;
    };
  }, [backgroundImage]);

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
        | { type: 'sticker'; stickerId: string; width: number; height: number }
        | {
            type: 'text';
            text: string;
            fontFamily: string;
            fontSize: number;
            color: string;
            bold: boolean;
            width: number;
            height: number;
          },
    ) => {
      // 新贴的东西落在当前视口中心：无论用户把墙面拖到多远，贴上去就在眼前
      const rect = wallRef.current?.getBoundingClientRect();
      const center = wallViewportCenter(viewRef.current, rect?.width ?? 0, rect?.height ?? 0);
      const spot = nextWallPlacement(itemsRef.current, WALL_DEFAULT_SCALE, center);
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

  const addText = () => {
    addItem({
      type: 'text',
      text: '在这里写一段文字',
      fontFamily: 'serif',
      fontSize: WALL_TEXT_DEFAULT_FONT_SIZE,
      color: WALL_TEXT_DEFAULT_COLOR,
      bold: false,
      width: WALL_TEXT_DEFAULT_WIDTH,
      height: WALL_TEXT_DEFAULT_HEIGHT,
    });
    setMenuOpen(false);
    toast('文本框贴好了，右侧可以改文字和样式');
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
    setFocusedVertex(null);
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

  // 日期/底部文字独立拖拽：坐标相对相纸宽高，允许盖到照片上，但不出相纸。
  // 相纸旋转后按反方向换算，指针往哪拖，文字就往哪走。
  const beginPolaroidTextDrag = (
    event: ReactPointerEvent<HTMLElement>,
    item: WallPolaroidItem,
    kind: 'date' | 'caption',
  ) => {
    event.stopPropagation();
    if (event.button !== 0) return;
    setSelectedId(item.id);
    const frameEl = event.currentTarget.closest('.wall-polaroid') as HTMLElement | null;
    const frame = frameEl?.getBoundingClientRect();
    if (!frameEl || !frame || frame.width <= 0 || frame.height <= 0) return;
    // offsetWidth/Height 不受旋转影响，用它换算百分比才准
    const frameWidth = frameEl.offsetWidth || frame.width;
    const frameHeight = frameEl.offsetHeight || frame.height;
    const defaultX =
      kind === 'date' ? WALL_POLAROID_DATE_DEFAULT_X : WALL_POLAROID_CAPTION_DEFAULT_X;
    const defaultY =
      kind === 'date' ? WALL_POLAROID_DATE_DEFAULT_Y : WALL_POLAROID_CAPTION_DEFAULT_Y;
    const originX =
      kind === 'date'
        ? clampPolaroidDatePosition(item.dateX, defaultX)
        : clampPolaroidDatePosition(item.captionX, defaultX);
    const originY =
      kind === 'date'
        ? clampPolaroidDatePosition(item.dateY, defaultY)
        : clampPolaroidDatePosition(item.captionY, defaultY);
    const rad = ((item.rotation || 0) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const startX = event.clientX;
    const startY = event.clientY;
    let moved = false;

    const onMove = (moveEvent: PointerEvent) => {
      const screenX = moveEvent.clientX - startX;
      const screenY = moveEvent.clientY - startY;
      if (!moved && Math.hypot(screenX, screenY) < 3) return;
      moved = true;
      const dx = ((screenX * cos + screenY * sin) / frameWidth) * 100;
      const dy = ((-screenX * sin + screenY * cos) / frameHeight) * 100;
      setItems((prev) => {
        const next = prev.map((entry) => {
          if (entry.id !== item.id || entry.type !== 'polaroid') return entry;
          const patch =
            kind === 'date'
              ? {
                  dateX: clampPolaroidDatePosition(originX + dx, defaultX),
                  dateY: clampPolaroidDatePosition(originY + dy, defaultY),
                }
              : {
                  captionX: clampPolaroidDatePosition(originX + dx, defaultX),
                  captionY: clampPolaroidDatePosition(originY + dy, defaultY),
                };
          return { ...entry, ...patch };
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

  // 拖动右下角把手改变纸张 / 相纸宽高；缩放后按当前比例换算位移。
  // 拍立得八向把手：拖边只改那一边，拖角同时改宽高；旋转后按相纸本地坐标计算。
  const beginResize = (
    event: ReactPointerEvent<HTMLElement>,
    item: WallItem,
    handle: WallResizeHandle = 'se',
  ) => {
    event.stopPropagation();
    if (event.button !== 0) return;
    setSelectedId(item.id);
    const zoom = viewRef.current.zoom || 1;
    const base =
      item.type === 'polaroid'
        ? WALL_POLAROID_BASE
        : item.type === 'sticker'
          ? WALL_STICKER_BASE
          : item.type === 'shape'
            ? WALL_SHAPE_BASE
            : item.type === 'text'
              ? WALL_TEXT_BASE
              : WALL_NOTE_BASE;
    const unit = base * (item.scale || 1) * zoom;
    if (unit <= 0) return;
    const isPolaroid = item.type === 'polaroid';
    const wallRect = isPolaroid ? wallRef.current?.getBoundingClientRect() : null;
    if (isPolaroid && (!wallRect || wallRect.width <= 0 || wallRect.height <= 0)) return;
    const wallWidth = wallRect?.width ?? 0;
    const wallHeight = wallRect?.height ?? 0;
    const startX = event.clientX;
    const startY = event.clientY;
    const originWidth = item.width ?? 1;
    const originHeight =
      item.height ?? (item.type === 'text' ? WALL_TEXT_DEFAULT_HEIGHT : 1);
    let moved = false;

    const onMove = (moveEvent: PointerEvent) => {
      const screenX = moveEvent.clientX - startX;
      const screenY = moveEvent.clientY - startY;
      if (!moved && Math.hypot(screenX, screenY) < 3) return;
      moved = true;
      if (isPolaroid) {
        // 拖边只改被拖的那一条边，拖角同时改宽高；旋转后按相纸本地坐标换算
        const shaped = resizeWallPolaroidFromDrag(item, screenX, screenY, {
          unit,
          wallWidth: wallWidth * zoom,
          wallHeight: wallHeight * zoom,
          handle,
        });
        if (!shaped) return;
        setItems((prev) => {
          const next = prev.map((entry) =>
            entry.id === item.id && entry.type === 'polaroid' && item.type === 'polaroid'
              ? { ...entry, x: shaped.x, y: shaped.y, width: shaped.width, height: shaped.height }
              : entry,
          );
          itemsRef.current = next;
          return next;
        });
        return;
      }
      const dx = screenX / unit;
      const dy = screenY / unit;
      const shaped = resizeWallShape(originWidth, originHeight, dx, dy);
      setItems((prev) => {
        const next = prev.map((entry) => {
          if (entry.id !== item.id) return entry;
          if (entry.type === 'note' && item.type === 'note') {
            return { ...entry, width: shaped.width, height: shaped.height };
          }
          if (entry.type === 'sticker' && item.type === 'sticker') {
            return { ...entry, width: shaped.width, height: shaped.height };
          }
          if (entry.type === 'shape' && item.type === 'shape') {
            return { ...entry, width: shaped.width, height: shaped.height };
          }
          if (entry.type === 'text' && item.type === 'text') {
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

  /**
   * 拖动三角形/四边形/梯形的顶点。
   * 顶点可以拖到图形框外；三角形与四边形只动被拖的点（三角形对边自然锁定），
   * 梯形则整条底边平移，另一条底边不动，因此上下底始终平行。
   */
  const beginVertexDrag = (
    event: ReactPointerEvent<HTMLElement>,
    item: WallShapeItem,
    index: number,
  ) => {
    event.stopPropagation();
    event.preventDefault();
    if (event.button !== 0 || !isWallPolygonKind(item.shape)) return;
    setSelectedId(item.id);
    setFocusedVertex({ itemId: item.id, index });
    const zoom = viewRef.current.zoom || 1;
    const widthPx = WALL_SHAPE_BASE * (item.scale || 1) * (item.width ?? 1) * zoom;
    const heightPx = WALL_SHAPE_BASE * (item.scale || 1) * (item.height ?? 1) * zoom;
    if (widthPx <= 0 || heightPx <= 0) return;

    const startX = event.clientX;
    const startY = event.clientY;
    const origin = (item.vertices ?? defaultShapeVertices(item.shape)).map((point) => ({ ...point }));
    const rad = ((item.rotation || 0) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const kind = item.shape;
    let moved = false;

    const onMove = (moveEvent: PointerEvent) => {
      const screenX = moveEvent.clientX - startX;
      const screenY = moveEvent.clientY - startY;
      if (!moved && Math.hypot(screenX, screenY) < 3) return;
      moved = true;
      // 屏幕位移先逆旋转到图形本地坐标，再换算成相对宽高的百分比
      const localX = ((screenX * cos + screenY * sin) / widthPx) * 100;
      const localY = ((-screenX * sin + screenY * cos) / heightPx) * 100;
      const next =
        kind === 'trapezoid'
          ? moveTrapezoidBase(origin, index, localX, localY)
          : moveShapeVertex(origin, index, origin[index].x + localX, origin[index].y + localY);
      setItems((prev) => {
        const updated = prev.map((entry) =>
          entry.id === item.id && entry.type === 'shape' ? { ...entry, vertices: next } : entry,
        );
        itemsRef.current = updated;
        return updated;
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

  // 工具栏选中一种图形后，在墙面空白处按住拖动即可画出对应图形。
  const beginDraw = (event: ReactPointerEvent<HTMLDivElement>, kind: WallShapeKind) => {
    const rect = wallRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    event.preventDefault();
    const zoom = viewRef.current.zoom || 1;
    const toPoint = (clientX: number, clientY: number) => ({
      x: ((clientX - rect.left) - viewRef.current.panX) / (rect.width * zoom),
      y: ((clientY - rect.top) - viewRef.current.panY) / (rect.height * zoom),
    });
    const start = toPoint(event.clientX, event.clientY);
    let latest = start;
    let moved = false;
    // 直线取首尾两点；画笔沿途采样，落成物件时再折进 0～100 的包围盒坐标
    const trail: { x: number; y: number }[] = [{ ...start }];
    const isStroke = kind === 'line' || kind === 'brush';
    const isPolygon = isWallPolygonKind(kind);

    const boundsOf = (points: { x: number; y: number }[]) => {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const point of points) {
        minX = Math.min(minX, point.x);
        minY = Math.min(minY, point.y);
        maxX = Math.max(maxX, point.x);
        maxY = Math.max(maxY, point.y);
      }
      return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
    };

    const pointsInBox = (
      points: { x: number; y: number }[],
      box: ReturnType<typeof boundsOf>,
    ) =>
      points.map((point) => ({
        x: box.width > 1e-9 ? Math.round(((point.x - box.minX) / box.width) * 10000) / 100 : 50,
        y: box.height > 1e-9 ? Math.round(((point.y - box.minY) / box.height) * 10000) / 100 : 50,
      }));

    const onMove = (moveEvent: PointerEvent) => {
      const point = toPoint(moveEvent.clientX, moveEvent.clientY);
      latest = point;
      moved = true;
      if (kind === 'brush') {
        const last = trail[trail.length - 1];
        const distance = Math.hypot(
          (point.x - last.x) * rect.width * zoom,
          (point.y - last.y) * rect.height * zoom,
        );
        if (distance >= 2 && trail.length < WALL_MAX_SHAPE_POINTS) trail.push(point);
      } else if (kind === 'line') {
        trail.splice(0, trail.length, start, point);
      }
      const box = boundsOf(isStroke ? trail : [start, point]);
      setShapeDraft({
        shape: kind,
        left: box.minX,
        top: box.minY,
        width: box.width,
        height: box.height,
        points: pointsInBox(isStroke ? trail : [start, point], box),
        vertices: isPolygon ? defaultShapeVertices(kind) : undefined,
      });
    };

    const finish = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      setShapeDraft(null);
      const box = boundsOf(isStroke ? trail : [start, latest]);
      // 预览在 wall-world 里按百分比绘制，世界本身还会被 zoom 缩放；
      // 这里存的是世界内像素尺寸，不能再乘 zoom，否则缩放墙面后落地尺寸会翻倍/缩半。
      const draggedWidth = box.width * rect.width;
      const draggedHeight = box.height * rect.height;
      const dragged = moved && (draggedWidth * zoom >= 8 || draggedHeight * zoom >= 8);
      const fallback: [number, number] =
        kind === 'rect'
          ? [180, 120]
          : kind === 'circle'
            ? [140, 140]
            : kind === 'triangle'
              ? [160, 150]
              : kind === 'quad' || kind === 'trapezoid'
                ? [170, 130]
                : kind === 'brush'
                  ? [160, 120]
                  : [220, 80];
      // 与预览的最小宽高保持一致，松手后不会突然变样
      const widthPx = dragged ? Math.max(draggedWidth, rect.width * 0.01) : fallback[0];
      const heightPx = dragged ? Math.max(draggedHeight, rect.height * 0.01) : fallback[1];
      let points: { x: number; y: number }[] | undefined;
      if (kind === 'line') {
        points = dragged ? pointsInBox(trail, box) : [{ x: 2, y: 50 }, { x: 98, y: 50 }];
      } else if (kind === 'brush') {
        points = dragged ? pointsInBox(trail, box) : [{ x: 50, y: 50 }, { x: 50, y: 50 }];
      }
      const vertices = isPolygon ? defaultShapeVertices(kind) : undefined;
      const item: WallShapeItem = {
        id: crypto.randomUUID(),
        type: 'shape',
        shape: kind,
        x: normalizeWallPoint(dragged ? (box.minX + box.maxX) / 2 : start.x),
        y: normalizeWallPoint(dragged ? (box.minY + box.maxY) / 2 : start.y),
        scale: 1,
        rotation: 0,
        zIndex: zTop(itemsRef.current) + 1,
        width: clampWallShape(widthPx / WALL_SHAPE_BASE),
        height: clampWallShape(heightPx / WALL_SHAPE_BASE),
        strokeColor: WALL_SHAPE_STROKE,
        fillColor: WALL_SHAPE_FILL,
        fillEnabled: kind === 'rect' || kind === 'circle' || isPolygon,
        lineWidth: WALL_DEFAULT_LINE_WIDTH,
        ...(points ? { points } : {}),
        ...(vertices ? { vertices } : {}),
      };
      mutateItems((prev) => [...prev, item]);
      setSelectedId(item.id);
      setFocusedVertex(null);
      toast(
        isPolygon
          ? `${SHAPE_LABELS[kind]}画好了，拖顶点可以改形状，拖右下角可以改大小`
          : `${SHAPE_LABELS[kind]}画好了，拖右下角可以改大小和形状`,
      );
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  };

  const chooseTool = (kind: WallShapeKind) => {
    setTool((current) => (current === kind ? null : kind));
    setToolMenuOpen(false);
    setSelectedId(null);
  };

  // 在墙面空白处按住拖动即平移整面墙；移动超过阈值立刻响应，不再等长按。
  const beginCanvasPan = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    if (tool) {
      // 空墙提示层也当作墙面，选出工具栏后可以直接画
      const target = event.target as HTMLElement;
      if (target === event.currentTarget || target.closest('.wall-empty')) beginDraw(event, tool);
      return;
    }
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
    toast(
      selected.type === 'note'
        ? '便签已从墙上取下，随笔仍留在数据里'
        : selected.type === 'sticker'
          ? '贴纸已从墙上取下'
          : selected.type === 'shape'
            ? '图形已从墙上取下'
            : '拍立得已从墙上取下',
    );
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
    // 新建墙面时可以直接起名；取消就不建，留空沿用默认的「墙面 N」
    const named = window.prompt('给新墙面起个名字', nextWallName(wallsRef.current));
    if (named === null) return;
    await flush();
    try {
      const saved = await api.createWall(named.trim() || undefined);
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

  /** 重命名一面墙：只改名称，便签与墙纸原样保留；清空名字则回到「墙面 N」。 */
  const renameWall = async (wallId: string) => {
    setWallMenu(null);
    const index = wallsRef.current.findIndex((entry) => entry.wallId === wallId);
    const wall = wallsRef.current[index];
    if (!wall) return;
    const next = window.prompt('给这面墙起个名字', wall.name ?? wallDisplayName(wall, index));
    if (next === null) return;
    if (next.trim() === (wall.name ?? '')) return;
    await flush();
    try {
      const saved = await api.renameWall(wallId, next.trim() || null);
      setWalls(saved.walls);
      wallsRef.current = saved.walls;
      queryClient.setQueryData<WallPayload>(['wall'], saved);
      toast(next.trim() ? '墙面名字改好了' : '已恢复默认墙面名');
    } catch (err) {
      toast((err as ApiError).message, 'error');
    }
  };

  const removeWall = async (wallId: string) => {
    setWallMenu(null);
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
            item.id === currentId && item.type === 'polaroid'
              ? { ...item, photoId: photo.id, dateText: undefined }
              : item,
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
      if (toolMenuOpen) {
        setToolMenuOpen(false);
        return;
      }
      if (tool) {
        setTool(null);
        return;
      }
      setSelectedId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [composerOpen, menuOpen, toolMenuOpen, tool]);

  // 面板内部的操作不收起；点墙面物件由它自己切换选中；其余外侧区域点击才收起
  useEffect(() => {
    if (!selectedId) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('.wall-inspector')) return;
      if (target.closest('.wall-note, .wall-polaroid, .wall-sticker, .wall-shape, .wall-text')) return;
      setSelectedId(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [selectedId]);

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
            <button
              className="wall-add-btn"
              onClick={() => {
                setMenuOpen((open) => !open);
                setToolMenuOpen(false);
              }}
            >
              ＋ 贴一张
            </button>
            <button className="wall-add-btn" onClick={() => setShelfOpen(true)}>
              贴纸库
            </button>
            <button
              className={`wall-add-btn ${tool ? 'is-active' : ''}`}
              aria-pressed={tool !== null}
              onClick={() => {
                setToolMenuOpen((open) => !open);
                setMenuOpen(false);
              }}
            >
              工具栏
            </button>
            {toolMenuOpen ? (
              <div className="wall-menu wall-tool-menu">
                {(['rect', 'circle', 'arrow', 'line', 'brush', 'triangle', 'quad', 'trapezoid'] as WallShapeKind[]).map(
                  (kind) => (
                    <button
                      key={kind}
                      className={tool === kind ? 'is-active' : ''}
                      onClick={() => chooseTool(kind)}
                    >
                      {SHAPE_LABELS[kind]}
                    </button>
                  ),
                )}
                {tool ? <button onClick={() => setTool(null)}>退出绘制</button> : null}
              </div>
            ) : null}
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
                <button onClick={addText}>写一段文字</button>
              </div>
            ) : null}
          </div>
        </header>

        <div className="wall-stage">
          <aside className="wall-side">
            <div className="wall-tabs" role="tablist" aria-label="墙面">
              {walls.map((entry, index) => (
                <div
                  className={`wall-tab ${entry.wallId === currentWallId ? 'is-active' : ''}`}
                  key={entry.wallId}
                  title="右键可以给这面墙改名"
                  onContextMenu={(event) => {
                    event.preventDefault();
                    setWallMenu({ x: event.clientX, y: event.clientY, wallId: entry.wallId });
                  }}
                >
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
          </aside>

          <div
            className={`wall-canvas wallpaper-${wallpaper} ${backgroundImage ? 'has-custom-bg' : ''} ${
              panning ? 'is-panning' : ''
            } ${tool ? 'is-drawing' : ''}`}
            ref={wallRef}
            style={{
              ...wallBackdropVars(view),
              ...(backgroundImage
                ? {
                    '--wall-bg-image': `url("${
                      wallpaperTile ?? photoThumbUrlById(backgroundImage, '1600')
                    }")`,
                  }
                : {}),
            } as CSSProperties}
            onPointerDown={beginCanvasPan}
            onClick={(event) => {
              if (pannedRef.current) {
                pannedRef.current = false;
                return;
              }
              // 绘制工具启用时，这一次点击属于“放图形”，不要顺手取消选中
              if (tool) return;
              if (event.target === event.currentTarget) setSelectedId(null);
            }}
          >
            {items.length === 0 ? (
              <div className="wall-empty">
                <p>墙上还什么都没有</p>
                <span>点右上角「＋ 贴一张」，先贴张便签试试</span>
              </div>
            ) : null}

            {tool ? (
              <div className="wall-draw-hint">
                按住拖动绘制{SHAPE_LABELS[tool]}，点一下也可以放下默认大小 · Esc 退出
              </div>
            ) : null}

            <div
              className="wall-world"
              style={{
                transform: `translate(${view.panX}px, ${view.panY}px) scale(${view.zoom})`,
              }}
            >
              {shapeDraft ? (
                <figure
                  className="wall-shape wall-shape-preview"
                  style={{
                    left: `${(shapeDraft.left + shapeDraft.width / 2) * 100}%`,
                    top: `${(shapeDraft.top + shapeDraft.height / 2) * 100}%`,
                    width: `${Math.max(shapeDraft.width, 0.01) * 100}%`,
                    height: `${Math.max(shapeDraft.height, 0.01) * 100}%`,
                    transform: 'translate(-50%, -50%)',
                    zIndex: zTop(items) + 1,
                  }}
                >
                  <ShapeGraphic
                    shape={shapeDraft.shape}
                    strokeColor={WALL_SHAPE_STROKE}
                    fillColor={WALL_SHAPE_FILL}
                    fillEnabled={
                      shapeDraft.shape !== 'arrow' &&
                      shapeDraft.shape !== 'line' &&
                      shapeDraft.shape !== 'brush'
                    }
                    lineWidth={WALL_DEFAULT_LINE_WIDTH}
                    points={shapeDraft.points}
                    vertices={shapeDraft.vertices}
                  />
                </figure>
              ) : null}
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
                            style={{
                              backgroundImage: `url("${photoThumbUrlById(item.paperImage)}")`,
                              opacity: item.paperOpacity ?? WALL_PAPER_OPACITY_DEFAULT,
                            }}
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
                  if (item.type === 'text') {
                    const gradient = wallGradientCss(item.colorGradient);
                    return (
                      <figure
                        key={item.id}
                        className={`wall-text ${selectedId === item.id ? 'is-selected' : ''}`}
                        style={{
                          left: `${item.x * 100}%`,
                          top: `${item.y * 100}%`,
                          width: `${WALL_TEXT_BASE * item.scale * (item.width ?? 1)}px`,
                          height: `${
                            WALL_TEXT_BASE * item.scale * (item.height ?? WALL_TEXT_DEFAULT_HEIGHT)
                          }px`,
                          transform: `translate(-50%, -50%) rotate(${item.rotation}deg)`,
                          zIndex: item.zIndex,
                        }}
                        onPointerDown={(event) => beginDrag(event, item)}
                      >
                        <div
                          className="wall-text-body"
                          style={{
                            fontFamily: fontStack(item.fontFamily ?? 'serif'),
                            fontSize: `${item.fontSize * item.scale}px`,
                            // 渐变时把颜色铺到文字上：背景裁切到字形，文字本身透明
                            color: gradient ? 'transparent' : item.color,
                            backgroundImage: gradient,
                            WebkitBackgroundClip: gradient ? 'text' : undefined,
                            backgroundClip: gradient ? 'text' : undefined,
                            fontWeight: item.bold ? 700 : undefined,
                          }}
                        >
                          {item.text || <span className="wall-text-placeholder">写一段文字…</span>}
                        </div>
                        <span
                          className="wall-text-resize"
                          title="拖动改变文本框大小，文字会自动换行"
                          onPointerDown={(event) => beginResize(event, item)}
                        />
                      </figure>
                    );
                  }
                  if (item.type === 'shape') {
                    const shapeWidth = WALL_SHAPE_BASE * item.scale * (item.width ?? 1);
                    const shapeHeight = WALL_SHAPE_BASE * item.scale * (item.height ?? 1);
                    return (
                      <figure
                        key={item.id}
                        className={`wall-shape wall-shape-${item.shape} ${selectedId === item.id ? 'is-selected' : ''}`}
                        style={{
                          left: `${item.x * 100}%`,
                          top: `${item.y * 100}%`,
                          width: `${shapeWidth}px`,
                          height: `${shapeHeight}px`,
                          transform: `translate(-50%, -50%) rotate(${item.rotation}deg)`,
                          zIndex: item.zIndex,
                        }}
                        onPointerDown={(event) => beginDrag(event, item)}
                      >
                        <ShapeGraphic {...item} width={shapeWidth} height={shapeHeight} />
                        <span
                          className="wall-shape-resize"
                          title="拖动改变图形大小与形状"
                          onPointerDown={(event) => beginResize(event, item)}
                        />
                        {selectedId === item.id && isWallPolygonKind(item.shape)
                          ? (item.vertices ?? defaultShapeVertices(item.shape)).map((vertex, index) => (
                              <span
                                key={`vertex-${index}`}
                                className={`wall-shape-vertex ${
                                  focusedVertex?.itemId === item.id && focusedVertex.index === index
                                    ? 'is-active'
                                    : ''
                                }`}
                                title="拖动顶点改变形状"
                                style={{ left: `${vertex.x}%`, top: `${vertex.y}%` }}
                                onPointerDown={(event) => beginVertexDrag(event, item, index)}
                              />
                            ))
                          : null}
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
                  // 四边留白各自独立，且随相纸缩放与宽高倍数一起缩放
                  const insets = polaroidPhotoInsets(item);
                  // 相纸质感只影响纸面，缺省按哑光渲染
                  const paperTexture = normalizePolaroidTexture(item.paperTexture);
                  const dateGradient = wallGradientCss(item.dateColorGradient);
                  return (
                    <figure
                      key={item.id}
                      className={`wall-polaroid paper-${paperTexture}${
                        selectedId === item.id ? ' is-selected' : ''
                      }`}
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
                      <div
                        className="wall-polaroid-photo"
                        style={{
                          top: `${insets.top}px`,
                          right: `${insets.right}px`,
                          bottom: `${insets.bottom}px`,
                          left: `${insets.left}px`,
                        }}
                      >
                        {photo ? <img src={thumbUrl(photo, '640')} alt={photo.originalName} draggable={false} /> : null}
                      </div>
                      {(() => {
                        const caption = item.caption.trim();
                        // 没勾选“显示文字”或没写内容时，连占位字样都不渲染
                        if (item.showCaption === false || !caption) return null;
                        return (
                          <figcaption
                            title="拖动调整文字位置"
                            style={{
                              left: `${clampPolaroidDatePosition(
                                item.captionX,
                                WALL_POLAROID_CAPTION_DEFAULT_X,
                              )}%`,
                              top: `${clampPolaroidDatePosition(
                                item.captionY,
                                WALL_POLAROID_CAPTION_DEFAULT_Y,
                              )}%`,
                              fontFamily: fontStack(item.captionFont ?? 'serif'),
                              fontSize: `${polaroidCaptionFontSize(item.scale, item.captionSize)}px`,
                              transform: `translate(-50%, -50%) rotate(${item.captionRotation ?? 0}deg)`,
                            }}
                            onPointerDown={(event) => beginPolaroidTextDrag(event, item, 'caption')}
                          >
                            {caption}
                          </figcaption>
                        );
                      })()}
                      {(() => {
                        const dateText = wallPolaroidDateText(item, photo);
                        if (!dateText) return null;
                        return (
                          <span
                            className="wall-polaroid-date"
                            title="拖动调整日期位置"
                            style={{
                              left: `${clampPolaroidDatePosition(
                                item.dateX,
                                WALL_POLAROID_DATE_DEFAULT_X,
                              )}%`,
                              top: `${clampPolaroidDatePosition(
                                item.dateY,
                                WALL_POLAROID_DATE_DEFAULT_Y,
                              )}%`,
                              fontFamily: fontStack(item.dateFont ?? 'serif'),
                              fontSize: `${polaroidDateFontSize(item.scale, item.dateSize)}px`,
                              // 渐变时把颜色铺到文字上，纯色与未设置时保持原有墨色
                              color: dateGradient
                                ? 'transparent'
                                : normalizeWallColor(item.dateColor) ?? undefined,
                              backgroundImage: dateGradient,
                              WebkitBackgroundClip: dateGradient ? 'text' : undefined,
                              backgroundClip: dateGradient ? 'text' : undefined,
                              transform: `translate(-50%, -50%) rotate(${item.dateRotation ?? 0}deg)`,
                            }}
                            onPointerDown={(event) => beginPolaroidTextDrag(event, item, 'date')}
                          >
                            {dateText}
                          </span>
                        );
                      })()}
                      {/* 四条边各改一条边，四个角同时改宽高；右下角沿用原来的把手样式 */}
                      {WALL_RESIZE_HANDLES.map((handle) =>
                        handle === 'se' ? (
                          <span
                            key={handle}
                            className="wall-polaroid-resize"
                            title="拖动改变相纸大小与形状"
                            style={{ cursor: wallResizeCursor(handle, item.rotation) }}
                            onPointerDown={(event) => beginResize(event, item)}
                          />
                        ) : (
                          <span
                            key={handle}
                            className={`wall-polaroid-handle is-${handle}`}
                            title={handle.length === 1 ? '拖动改变这一边的位置' : '拖动改变相纸大小'}
                            style={{ cursor: wallResizeCursor(handle, item.rotation) }}
                            onPointerDown={(event) => beginResize(event, item, handle)}
                          />
                        ),
                      )}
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
                    {selected.type === 'note'
                      ? '便签'
                      : selected.type === 'sticker' ? '贴纸'
                        : selected.type === 'shape'
                          ? SHAPE_LABELS[selected.shape]
                          : selected.type === 'text'
                            ? '文字'
                            : '拍立得'}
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
                    {selected.paperImage ? (
                      <div className="wall-field">
                        <span>
                          纸张图片透明度{' '}
                          <em>
                            {Math.round((selected.paperOpacity ?? WALL_PAPER_OPACITY_DEFAULT) * 100)}%
                          </em>
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          value={Math.round(
                            (selected.paperOpacity ?? WALL_PAPER_OPACITY_DEFAULT) * 100,
                          )}
                          onChange={(event) =>
                            updateSelected({
                              paperOpacity: clampPaperOpacity(Number(event.target.value) / 100),
                            } as Partial<WallItem>)
                          }
                        />
                      </div>
                    ) : null}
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
                    <div className="wall-field">
                      <span>
                        照片留白 <em>四边独立</em>
                      </span>
                      <div className="wall-photo-pads">
                        {POLAROID_PAD_FIELDS.map((field) => {
                          const value = normalizePolaroidPhotoPad(selected[field.key], field.fallback);
                          return (
                            <label className="wall-photo-pad" key={field.key}>
                              <span>{field.label}</span>
                              <input
                                type="range"
                                min={0}
                                max={WALL_POLAROID_PAD_MAX}
                                step={1}
                                value={value}
                                aria-label={`照片${field.label}留白`}
                                onChange={(event) =>
                                  updateSelected({
                                    [field.key]: normalizePolaroidPhotoPad(
                                      event.target.value,
                                      field.fallback,
                                    ),
                                  } as Partial<WallItem>)
                                }
                              />
                              <em>{value}</em>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                    <div className="wall-field">
                      <span>
                        相纸质感{' '}
                        <em>
                          {WALL_POLAROID_TEXTURE_LABELS[normalizePolaroidTexture(selected.paperTexture)]}
                        </em>
                      </span>
                      <div className="wall-paper-textures">
                        {WALL_POLAROID_TEXTURES.map((texture) => (
                          <button
                            key={texture}
                            type="button"
                            className={`wall-texture is-${texture}${
                              normalizePolaroidTexture(selected.paperTexture) === texture
                                ? ' is-active'
                                : ''
                            }`}
                            aria-pressed={
                              normalizePolaroidTexture(selected.paperTexture) === texture
                            }
                            onClick={() =>
                              updateSelected({ paperTexture: texture } as Partial<WallItem>)
                            }
                          >
                            {WALL_POLAROID_TEXTURE_LABELS[texture]}
                          </button>
                        ))}
                      </div>
                    </div>
                    <label className="wall-check">
                      <input
                        type="checkbox"
                        checked={selected.showCaption !== false}
                        onChange={(event) =>
                          updateSelected({ showCaption: event.target.checked } as Partial<WallItem>)
                        }
                      />
                      显示文字
                    </label>
                    <label className="wall-field">
                      <span>底部那行字</span>
                      <input
                        value={selected.caption}
                        maxLength={60}
                        placeholder="例如：夏天的风"
                        onChange={(event) => updateSelected({ caption: event.target.value } as Partial<WallItem>)}
                      />
                    </label>
                    <div className="wall-field">
                      <span>字体</span>
                      <FontPicker
                        value={selected.captionFont ?? 'serif'}
                        onChange={(captionFont) => updateSelected({ captionFont } as Partial<WallItem>)}
                      />
                    </div>
                    <PolaroidSizeField
                      label="文字字号"
                      value={selected.captionSize}
                      normalize={normalizePolaroidCaptionSize}
                      onChange={(captionSize) =>
                        updateSelected({ captionSize } as Partial<WallItem>)
                      }
                    />
                    <div className="wall-field">
                      <span>
                        文字角度 <em>{Math.round(selected.captionRotation ?? 0)}°</em>
                      </span>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        step={1}
                        value={selected.captionRotation ?? 0}
                        aria-label="文字旋转角度"
                        onChange={(event) =>
                          updateSelected({
                            captionRotation: Number(event.target.value),
                          } as Partial<WallItem>)
                        }
                      />
                    </div>
                    <label className="wall-check">
                      <input
                        type="checkbox"
                        checked={Boolean(selected.showDate)}
                        onChange={(event) =>
                          updateSelected({ showDate: event.target.checked } as Partial<WallItem>)
                        }
                      />
                      显示日期
                    </label>
                    {selected.showDate ? (
                      <>
                        {selectedPhoto?.takenAtSource === 'exif' ? (
                          <p className="wall-hint">
                            照片拍摄日期：{formatWallPolaroidDate(selectedPhoto.takenAt) ?? '—'}
                          </p>
                        ) : (
                          <label className="wall-field">
                            <span>拍摄日期</span>
                            <input
                              type="date"
                              value={selected.dateText ? selected.dateText.replaceAll('.', '-') : ''}
                              onChange={(event) =>
                                updateSelected({
                                  dateText: formatWallPolaroidDate(event.target.value) ?? '',
                                } as Partial<WallItem>)
                              }
                            />
                          </label>
                        )}
                        <div className="wall-field">
                          <span>日期字体</span>
                          <div className="wall-date-fonts" role="group" aria-label="日期字体">
                            {WALL_POLAROID_DATE_FONTS.map((preset) => (
                              <button
                                key={preset.id}
                                type="button"
                                className={`wall-date-font${
                                  (selected.dateFont ?? 'serif') === preset.id ? ' is-active' : ''
                                }`}
                                onClick={() =>
                                  updateSelected({ dateFont: preset.id } as Partial<WallItem>)
                                }
                              >
                                <span
                                  className="wall-date-font-sample"
                                  style={{ fontFamily: fontStack(preset.id) }}
                                >
                                  2026.11.22
                                </span>
                                <span className="wall-date-font-label">{preset.label}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                        <WallGradientColorField
                          label="日期颜色"
                          color={selected.dateColor ?? WALL_POLAROID_DATE_COLOR_DEFAULT}
                          gradient={selected.dateColorGradient}
                          fallbackColor={WALL_POLAROID_DATE_COLOR_DEFAULT}
                          onChange={(patch) =>
                            updateSelected({
                              ...(patch.color === undefined ? {} : { dateColor: patch.color }),
                              dateColorGradient: patch.colorGradient,
                            } as Partial<WallItem>)
                          }
                        />
                        <PolaroidSizeField
                          label="日期字号"
                          value={selected.dateSize}
                          normalize={normalizePolaroidDateSize}
                          onChange={(dateSize) =>
                            updateSelected({ dateSize } as Partial<WallItem>)
                          }
                        />
                        <div className="wall-field">
                          <span>
                            日期角度 <em>{Math.round(selected.dateRotation ?? 0)}°</em>
                          </span>
                          <input
                            type="range"
                            min={-180}
                            max={180}
                            step={1}
                            value={selected.dateRotation ?? 0}
                            aria-label="日期旋转角度"
                            onChange={(event) =>
                              updateSelected({
                                dateRotation: Number(event.target.value),
                              } as Partial<WallItem>)
                            }
                          />
                        </div>
                        {wallPolaroidDateText(selected, selectedPhoto) ? null : (
                          <p className="wall-hint">这张照片没有拍摄日期，请手动填写。</p>
                        )}
                      </>
                    ) : null}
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

                {selected.type === 'text' ? (
                  <>
                    <label className="wall-field">
                      <span>文字内容</span>
                      <textarea
                        rows={4}
                        maxLength={WALL_TEXT_MAX_LENGTH}
                        value={selected.text}
                        placeholder="写一段文字…"
                        style={{
                          fontFamily: fontStack(selected.fontFamily ?? 'serif'),
                          fontWeight: selected.bold ? 700 : undefined,
                        }}
                        onChange={(event) =>
                          updateSelected({
                            text: event.target.value.slice(0, WALL_TEXT_MAX_LENGTH),
                          } as Partial<WallItem>)
                        }
                      />
                    </label>
                    <div className="wall-field">
                      <span>字体</span>
                      <FontPicker
                        value={selected.fontFamily ?? 'serif'}
                        onChange={(fontFamily) =>
                          updateSelected({ fontFamily } as Partial<WallItem>)
                        }
                      />
                      <label className="wall-check">
                        <input
                          type="checkbox"
                          checked={selected.bold}
                          onChange={(event) =>
                            updateSelected({ bold: event.target.checked } as Partial<WallItem>)
                          }
                        />
                        加粗
                      </label>
                    </div>
                    <WallTextSizeField
                      value={selected.fontSize}
                      onChange={(fontSize) => updateSelected({ fontSize } as Partial<WallItem>)}
                    />
                    <WallGradientColorField
                      label="文字颜色"
                      color={selected.color}
                      gradient={selected.colorGradient}
                      onChange={(patch) => updateSelected(patch as Partial<WallItem>)}
                    />
                    <p className="wall-hint">
                      拖动右下角把手可以改文本框大小，文字会按框宽自动换行。
                    </p>
                  </>
                ) : null}

                {selected.type === 'shape' ? (
                  <>
                    <div className="wall-field">
                      <span>边框色</span>
                      <ColorPicker
                        label="边框颜色"
                        value={selected.strokeColor}
                        onChange={(strokeColor) => updateSelected({ strokeColor } as Partial<WallItem>)}
                      />
                    </div>
                    {selected.shape === 'rect' ||
                    selected.shape === 'circle' ||
                    isWallPolygonKind(selected.shape) ? (
                      <>
                        <label className="wall-check">
                          <input
                            type="checkbox"
                            checked={selected.fillEnabled}
                            onChange={(event) =>
                              updateSelected({ fillEnabled: event.target.checked } as Partial<WallItem>)
                            }
                          />
                          填充内部
                        </label>
                        {selected.fillEnabled ? (
                          <div className="wall-field">
                            <span>填充色</span>
                            <ColorPicker
                              label="填充颜色"
                              value={selected.fillColor}
                              onChange={(fillColor) => updateSelected({ fillColor } as Partial<WallItem>)}
                            />
                          </div>
                        ) : null}
                      </>
                    ) : null}
                    <div className="wall-field">
                      <span>
                        {selected.shape === 'line' || selected.shape === 'brush' ? '粗细' : '线宽'}{' '}
                        <em>{selected.lineWidth.toFixed(1)}</em>
                      </span>
                      <input
                        type="range"
                        min={1}
                        max={16}
                        step={0.5}
                        value={selected.lineWidth}
                        onChange={(event) =>
                          updateSelected({ lineWidth: clampWallLineWidth(Number(event.target.value)) } as Partial<WallItem>)
                        }
                      />
                    </div>
                    <div className="wall-field">
                      <span>线型</span>
                      <div className="wall-line-styles" role="group" aria-label="线型">
                        <button
                          type="button"
                          className={selected.lineStyle === 'dashed' ? '' : 'is-active'}
                          onClick={() => updateSelected({ lineStyle: 'solid' } as Partial<WallItem>)}
                        >
                          实线
                        </button>
                        <button
                          type="button"
                          className={selected.lineStyle === 'dashed' ? 'is-active' : ''}
                          onClick={() => updateSelected({ lineStyle: 'dashed' } as Partial<WallItem>)}
                        >
                          虚线
                        </button>
                      </div>
                    </div>
                    {isWallPolygonKind(selected.shape) ? (
                      <p className="wall-hint">拖动图形上的圆点可以改形状，顶点可以拖到图形框外。</p>
                    ) : null}
                  </>
                ) : null}

                <div className="wall-field">
                  <span>
                    旋转 <em>{selected.rotation.toFixed(1)}°</em>
                  </span>
                  {/* 所有物件都可整圈旋转 -180°～180°；滑杆内不绕回，落盘时由服务端归一化 */}
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={0.5}
                    value={selected.rotation}
                    onChange={(event) => updateSelected({ rotation: Number(event.target.value) })}
                  />
                </div>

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
                  点墙上的便签、拍立得或文本框可以改字、换字体、缩放、倾斜、调层级；拖动就能换位置。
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

      {wallMenu ? (
        <>
          <div
            className="wall-menu-backdrop"
            onClick={() => setWallMenu(null)}
            onContextMenu={(event) => {
              event.preventDefault();
              setWallMenu(null);
            }}
          />
          <div className="wall-context-menu" style={{ left: wallMenu.x, top: wallMenu.y }}>
            <button
              className="wall-context-item"
              onClick={() => void renameWall(wallMenu.wallId)}
            >
              重命名这面墙
            </button>
            <button
              className="wall-context-item is-danger"
              disabled={walls.length <= 1}
              onClick={() => void removeWall(wallMenu.wallId)}
            >
              删除这面墙
            </button>
          </div>
        </>
      ) : null}

      <StickerShelf open={shelfOpen} onClose={() => setShelfOpen(false)} onPick={addStickerToWall} />
    </div>
  );
}
