import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, thumbUrl } from '../api.ts';
import { useApp } from '../state.ts';
import AlbumCover from '../components/AlbumCover.tsx';
import CoverWash from '../components/CoverWash.tsx';
import FontPicker from '../components/FontPicker.tsx';
import ColorPicker from '../components/ColorPicker.tsx';
import RichText from '../components/RichText.tsx';
import { fontStack } from '../../shared/fonts.ts';
import { COVER_PAPER, COVER_PRESETS, COVER_PRESET_IDS, coverTintRegions, normalizeCoverPreset } from '../../shared/coverPresets.ts';
import { defaultCoverBlocks } from '../../shared/coverLayout.ts';
import {
  DEFAULT_BODY_FONT_SIZE,
  DEFAULT_TITLE_FONT_SIZE,
  PAGE_RATIOS,
  PAGE_RATIO_VALUES,
  STYLE_PRESETS,
  TEXT_FONT_SIZE_MAX,
  TEXT_FONT_SIZE_MIN,
  TEXT_BOX_DEFAULT_HEIGHT,
  applyBoldToRange,
  applyFontToRange,
  boldAt,
  clampPosition,
  clampTextBoxHeight,
  defaultLayoutFor,
  layoutTextBlocks,
  planPhotoPlacement,
  fitPhotoBoxAnchored,
  normalizePageRatio,
  pageRatioCss,
  resizePhotoBoxAnchored,
  resizeTextBox,
  retargetFontRuns,
  scalePhotoBox,
  textFlow,
  textFlowStyle,
  textFontSize,
  type ResizeCorner,
} from '../../shared/albumLayout.ts';
import {
  DEFAULT_ALBUM_TYPOGRAPHY,
  defaultSpineTexts,
  normalizeAlbumCoverColor,
  normalizeAlbumPaper,
  normalizeAlbumTypography,
  normalizeSpineTexts,
  resolveAlbumPaper,
  resolveCoverRegionColors,
} from '../../shared/albumModel.ts';
import { insertAt, moveItem, parsePosition } from '../../shared/order.ts';
import {
  WALL_GRADIENT_DEFAULT_TO,
  WALL_GRADIENT_DIRECTIONS,
  WALL_GRADIENT_DIRECTION_LABELS,
  normalizeWallColor,
  normalizeWallGradient,
  wallGradientCss,
} from '../../shared/wall.ts';
import type {
  AlbumLayoutElement,
  AlbumLayoutPage,
  AlbumPageRatio,
  AlbumPageTemplate,
  AlbumPaper,
  AlbumSpineText,
  AlbumStyle,
  AlbumTypography,
  CoverPreset,
  Photo,
  WallGradientDirection,
  WallTextGradient,
} from '../../shared/types.ts';
import '../styles/albums.css';

const STEPS = ['选照片', '排顺序', '选风格', '配封面', '排版', '生成'];

const DEFAULT_TYPO: AlbumTypography = DEFAULT_ALBUM_TYPOGRAPHY;


const TEXT_COLORS = ['#22201d', '#8c5a3c', '#b03a2e', '#3f6b5f', '#3d4f8c', '#7a3d6b'];

/**
 * 影集文字颜色：纯色沿用原有色块与选色盘；切到渐变时给出方向下拉与起止两个色块。
 * 方向与颜色规格完全复用 shared/wall.ts，与随心贴文本框一致。
 */
function AlbumTextColorField({
  color,
  fallbackColor,
  gradient,
  onChange,
}: {
  color: string;
  fallbackColor: string;
  gradient?: WallTextGradient;
  onChange: (patch: { color?: string; colorGradient?: WallTextGradient }) => void;
}) {
  const current = normalizeWallGradient(gradient);
  return (
    <div className="field layout-inspect-color">
      <span>文字颜色</span>
      <select
        className="input layout-gradient-direction"
        aria-label="文字颜色方向"
        value={current?.direction ?? 'solid'}
        onChange={(event) => {
          const next = event.target.value;
          if (next === 'solid') {
            onChange({ colorGradient: undefined });
            return;
          }
          onChange({
            colorGradient: {
              from: normalizeWallColor(color) ?? fallbackColor,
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
        <div className="layout-gradient-colors">
          <label className="layout-gradient-swatch">
            <span>起点色</span>
            <input
              type="color"
              aria-label="渐变起点色"
              value={current.from}
              onChange={(event) => onChange({ colorGradient: { ...current, from: event.target.value } })}
            />
          </label>
          <label className="layout-gradient-swatch">
            <span>终点色</span>
            <input
              type="color"
              aria-label="渐变终点色"
              value={current.to}
              onChange={(event) => onChange({ colorGradient: { ...current, to: event.target.value } })}
            />
          </label>
        </div>
      ) : (
        <>
          <div className="layout-colors">
            {TEXT_COLORS.map((swatch) => (
              <button
                key={swatch}
                className={`layout-color ${color === swatch ? 'active' : ''}`}
                style={{ background: swatch }}
                aria-label={`文字颜色 ${swatch}`}
                onClick={() => onChange({ color: swatch })}
              />
            ))}
            <input
              type="color"
              className="layout-color-input"
              aria-label="自定义文字颜色"
              value={color}
              onChange={(event) => onChange({ color: event.target.value })}
            />
          </div>
          <ColorPicker label="文字颜色" value={color} onChange={(next) => onChange({ color: next })} />
        </>
      )}
    </div>
  );
}

/** 取节点所属的元素节点，用于判断 DOM 选区落在哪个文本块里。 */
function elementOfNode(node: Node | null): HTMLElement | null {
  if (!node) return null;
  return node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node.parentElement;
}

/** 选区端点相对文本块开头的字符偏移；RichText 的多个 span 会自然拼成同一段文字。 */
function offsetInElement(container: Element, node: Node, offset: number): number {
  const range = document.createRange();
  range.selectNodeContents(container);
  try {
    range.setEnd(node, offset);
  } catch {
    return 0;
  }
  return range.toString().length;
}

/** 内页纸张覆盖选项；第一项「跟随封面」保存为 null。 */
const PAPER_CHOICES: { key: string; label: string; paper: AlbumPaper }[] = [
  { key: 'travel', label: '奶油纸', paper: COVER_PAPER.travel },
  { key: 'minimal', label: '雾蓝纸', paper: COVER_PAPER.minimal },
  { key: 'lifestyle', label: '暖米纸', paper: COVER_PAPER.lifestyle },
  { key: 'bw', label: '中性纸', paper: COVER_PAPER.bw },
  { key: 'academic', label: '深海纸', paper: COVER_PAPER.academic },
  // 深色纸张：墨色反过来用浅色，适合夜景、银幕与安静的人像
  { key: 'midnight', label: '墨夜纸', paper: { background: '#23252a', ink: '#e8e6df' } },
  { key: 'walnut-dark', label: '深褐纸', paper: { background: '#3a2f26', ink: '#f1e6d4' } },
  { key: 'pine', label: '松墨纸', paper: { background: '#22302b', ink: '#e6efe8' } },
  { key: 'indigo', label: '玄青纸', paper: { background: '#1e2c3a', ink: '#e4edf5' } },
];

export default function AlbumEditor() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast, openDrawer } = useApp();
  const albumQuery = useQuery({ queryKey: ['album', id], queryFn: () => api.album(id!), enabled: isEdit });

  const [step, setStep] = useState(1);
  const [hydrated, setHydrated] = useState(!isEdit);
  const [title, setTitle] = useState('');
  const [ids, setIds] = useState<string[]>([]);
  const [style, setStyle] = useState<AlbumStyle>('editorial');
  const [pageRatio, setPageRatio] = useState<AlbumPageRatio>('portrait');
  const [typo, setTypo] = useState<AlbumTypography>(DEFAULT_TYPO);
  const [coverId, setCoverId] = useState<string | null>(null);
  const [coverPreset, setCoverPreset] = useState<CoverPreset>('travel');
  const [coverColor, setCoverColor] = useState<string | null>(null);
  const [coverColors, setCoverColors] = useState<Record<string, string> | null>(null);
  const [coverRegion, setCoverRegion] = useState('base');
  const [spineTexts, setSpineTexts] = useState<AlbumSpineText[]>(defaultSpineTexts);
  const [paper, setPaper] = useState<AlbumPaper | null>(null);
  const [saving, setSaving] = useState(false);
  const [knownPhotos, setKnownPhotos] = useState<Record<string, Photo>>({});
  const [posEdit, setPosEdit] = useState<{ id: string; value: string } | null>(null);
  const [layoutPages, setLayoutPages] = useState<AlbumLayoutPage[] | null>(null);
  const [layoutPageIndex, setLayoutPageIndex] = useState(0);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const dragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    boxW: number;
    boxH: number;
    width: number;
    height: number;
  } | null>(null);
  const resizeRef = useRef<{
    id: string;
    kind: 'photo' | 'text';
    corner: ResizeCorner;
    startX: number;
    startY: number;
    box: { x: number; y: number; w: number; h: number };
    aspect: number;
    pageRatio: number;
    canvasW: number;
    canvasH: number;
  } | null>(null);
  const dragIndex = useRef<number | null>(null);
  const pageDragIndex = useRef<number | null>(null);
  /** 「文字内容」框最后一次选区；改字体或加粗时用它判断是否只改选中段。 */
  const textSelectionRef = useRef<{ id: string; start: number; end: number } | null>(null);
  /** 输入框本身：点击字体控件后选区仍在输入框里，直接读实时 selectionStart/End。 */
  const textAreaRef = useRef<HTMLTextAreaElement | null>(null);
  const textAreaElementIdRef = useRef<string | null>(null);
  const textBoxResizeRef = useRef<{ startY: number; startHeight: number } | null>(null);
  const [textBoxHeight, setTextBoxHeight] = useState(TEXT_BOX_DEFAULT_HEIGHT);

  useEffect(() => {
    if (!isEdit || !albumQuery.data || hydrated) return;
    const album = albumQuery.data.album;
    setTitle(album.title);
    setIds(album.photoIds);
    setStyle(album.stylePreset);
    setPageRatio(normalizePageRatio(album.pageRatio));
    setTypo(normalizeAlbumTypography(album.typography));
    setCoverId(album.coverPhotoId);
    setCoverPreset(normalizeCoverPreset(album.coverPreset));
    setCoverColor(normalizeAlbumCoverColor(album.coverColor));
    setCoverColors(album.coverColors ?? null);
    setCoverRegion('base');
    setSpineTexts(normalizeSpineTexts(album.spineTexts));
    setPaper(normalizeAlbumPaper(album.paper));
    setLayoutPages(album.layout ?? null);
    setHydrated(true);
  }, [isEdit, albumQuery.data, hydrated]);

  const photosQuery = useQuery({
    queryKey: ['photos-by-ids', ids.join(',')],
    queryFn: () => api.photosByIds(ids),
    enabled: ids.length > 0,
  });

  useEffect(() => {
    if (!photosQuery.data) return;
    setKnownPhotos((prev) => {
      const next = { ...prev };
      for (const photo of photosQuery.data.items) next[photo.id] = photo;
      return next;
    });
  }, [photosQuery.data]);

  // 画布上直接选中文字：把 DOM 选区换算成文本块内的字符区间。
  // 之后无论点字体、加粗还是输入框，都读同一份选区，行为保持一致。
  useEffect(() => {
    const onSelectionChange = () => {
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed || selection.rangeCount === 0) return;
      const range = selection.getRangeAt(0);
      const startElement = elementOfNode(range.startContainer)?.closest('.layout-el.text') as HTMLElement | null;
      const endElement = elementOfNode(range.endContainer)?.closest('.layout-el.text') as HTMLElement | null;
      if (!startElement || startElement !== endElement) return;
      const elementId = startElement.dataset.elementId;
      const body = startElement.querySelector('.layout-text');
      if (!elementId || !body) return;
      const page = layoutPages?.[layoutPageIndex];
      const text = page?.elements.find((el) => el.id === elementId)?.text ?? '';
      const from = Math.max(0, Math.min(offsetInElement(body, range.startContainer, range.startOffset), text.length));
      const to = Math.max(0, Math.min(offsetInElement(body, range.endContainer, range.endOffset), text.length));
      if (to <= from) return;
      textSelectionRef.current = { id: elementId, start: from, end: to };
      setSelectedElementId(elementId);
      // 同步高亮下方「文字内容」框的同一段，画布与输入框两处选区一致
      window.requestAnimationFrame(() => {
        const area = textAreaRef.current;
        if (area && textAreaElementIdRef.current === elementId) area.setSelectionRange(from, to);
      });
    };
    document.addEventListener('selectionchange', onSelectionChange);
    return () => document.removeEventListener('selectionchange', onSelectionChange);
  }, [layoutPages, layoutPageIndex]);

  const orderedPhotos = useMemo(
    () => ids.map((photoId) => knownPhotos[photoId]).filter((p): p is Photo => Boolean(p)),
    [ids, knownPhotos],
  );

  /**
   * 封面预览与成品同源：优先用排版页里用户真正排好的文字块；
   * 还没进入排版步骤时，用第 5 步将要生成的同一份默认文字块，保证前后看到的是同一套版式。
   * 必须放在「加载中提前返回」之前：否则首屏与加载完成两次渲染的 Hook 数量不同，会直接白屏。
   */
  const coverPreviewBlocks = useMemo(() => {
    const coverPage = layoutPages?.[0];
    return layoutTextBlocks(coverPage ? coverPage.elements : defaultCoverBlocks(coverPreset, title));
  }, [layoutPages, coverPreset, title]);

  const pickPhotos = () => {
    openDrawer({
      mode: 'select',
      selected: ids,
      title: '选择影集照片',
      sourceModule: 'album',
      onConfirm: (photos) => {
        setKnownPhotos((prev) => {
          const next = { ...prev };
          for (const photo of photos) next[photo.id] = photo;
          return next;
        });
        const nextIds = photos.map((photo) => photo.id);
        setIds(nextIds);
        if (!coverId || !nextIds.includes(coverId)) setCoverId(nextIds[0] ?? null);
      },
    });
  };

  const move = (from: number, to: number) => {
    setIds((prev) => moveItem(prev, from, to));
  };

  const applyPosition = (photoId: string, raw: string) => {
    const from = ids.indexOf(photoId);
    const target = parsePosition(raw, ids.length);
    if (from !== -1 && target !== null) move(from, target - 1);
    setPosEdit(null);
  };

  const sortByTakenAt = () => {
    setIds((prev) =>
      [...prev].sort((a, b) => (knownPhotos[a]?.takenAt ?? '').localeCompare(knownPhotos[b]?.takenAt ?? '')),
    );
  };

  const makeLayout = () =>
    defaultLayoutFor({
      title,
      coverPhotoId: coverId,
      photoIds: ids,
      stylePreset: style,
      coverPreset,
    });

  useEffect(() => {
    if (step !== 5 || layoutPages || orderedPhotos.length === 0) return;
    setLayoutPages(makeLayout());
    // 只在进入排版步骤且还没有排版时生成一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, layoutPages, orderedPhotos.length]);

  const newElementId = (prefix: string) =>
    `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

  /** 页面一律自由排版：封面与内页都可以直接拖动、缩放。 */
  const activeTemplate: AlbumPageTemplate = 'free';

  const updateElement = (elementId: string, patch: Partial<AlbumLayoutElement>) => {
    const editing = currentPage?.elements.find((el) => el.id === elementId);
    // 刊名与书名保持同步：改封面标题文字，就是在改影集书名。
    if (editing?.role === 'title' && typeof patch.text === 'string') setTitle(patch.text);
    setLayoutPages((prev) =>
      prev
        ? prev.map((page, index) =>
            index !== layoutPageIndex
              ? page
              : {
                  ...page,
                  elements: page.elements.map((el) => (el.id === elementId ? { ...el, ...patch } : el)),
                },
          )
        : prev,
    );
  };

  /**
   * 取当前有效选区：优先读输入框的实时 selectionStart/End（点击字体按钮后浏览器仍保留选区），
   * 读不到再回退到最近一次 onSelect / 画布选区的记录。这样不依赖事件触发顺序。
   */
  const readTextSelection = (elementId: string, text: string) => {
    const area = textAreaRef.current;
    if (area && textAreaElementIdRef.current === elementId && area.value.length === text.length) {
      const start = area.selectionStart;
      const end = area.selectionEnd;
      if (end > start && end <= text.length) return { start, end };
    }
    const stored = textSelectionRef.current;
    if (stored && stored.id === elementId && stored.end > stored.start && stored.end <= text.length) {
      return { start: stored.start, end: stored.end };
    }
    return null;
  };

  /** 记录输入框选区；折叠时清掉旧选区，确保之后无选区就整块生效。 */
  const recordTextSelection = (elementId: string, area: HTMLTextAreaElement) => {
    if (area.selectionEnd > area.selectionStart) {
      textSelectionRef.current = { id: elementId, start: area.selectionStart, end: area.selectionEnd };
    } else if (textSelectionRef.current?.id === elementId) {
      textSelectionRef.current = null;
    }
  };

  /** 改字体：有选区时只覆盖选中段，无选区时整块生效并清掉字体覆盖（保留加粗覆盖）。 */
  const applyFontFamily = (elementId: string, fontFamily: string) => {
    const element = currentPage?.elements.find((item) => item.id === elementId);
    if (!element) return;
    const text = element.text ?? '';
    const selection = element?.kind === 'text' ? readTextSelection(elementId, text) : null;
    if (selection) {
      updateElement(elementId, {
        fontRuns: applyFontToRange(text, element.fontRuns, selection.start, selection.end, fontFamily),
      });
      return;
    }
    const boldRuns = (element.fontRuns ?? [])
      .filter((run) => run.bold !== undefined)
      .map((run) => ({ start: run.start, end: run.end, bold: run.bold }));
    updateElement(elementId, { fontFamily, fontRuns: boldRuns.length > 0 ? boldRuns : undefined });
  };

  /** 加粗：有选区时只切换选中段，无选区时切换整块；两种路径都写入分段覆盖。 */
  const toggleBold = (elementId: string) => {
    const element = currentPage?.elements.find((item) => item.id === elementId);
    if (!element) return;
    const text = element.text ?? '';
    const selection = element?.kind === 'text' ? readTextSelection(elementId, text) : null;
    if (selection) {
      const next = !boldAt(text, element.fontRuns, selection.start, element.bold === true);
      updateElement(elementId, {
        fontRuns: applyBoldToRange(text, element.fontRuns, selection.start, selection.end, next),
      });
      return;
    }
    const fontRuns = (element.fontRuns ?? [])
      .filter((run) => run.fontFamily)
      .map((run) => ({ start: run.start, end: run.end, fontFamily: run.fontFamily }));
    updateElement(elementId, { bold: !element.bold, fontRuns: fontRuns.length > 0 ? fontRuns : undefined });
  };

  /** 照片元素按原图比例收框，元素边界就是画面边界；文字元素用自身框。 */
  const pageRatioValue = PAGE_RATIO_VALUES[pageRatio];
  const boxOf = (element: AlbumLayoutElement) => {
    const photo = element.kind === 'photo' && element.photoId ? knownPhotos[element.photoId] : undefined;
    if (!photo || photo.width <= 0 || photo.height <= 0) return element;
    // 与阅读器、PDF 共用同一套贴边收框规则，并把页面宽高比一起带进去，
    // 否则竖版 / 横版页面上的照片比例会和成品不一致。
    return fitPhotoBoxAnchored(element, photo.width / photo.height, pageRatioValue);
  };

  const startDrag = (event: React.PointerEvent<HTMLElement>, element: AlbumLayoutElement) => {
    const canvas = (event.currentTarget.closest('.layout-canvas') as HTMLElement | null)?.getBoundingClientRect();
    if (!canvas) return;
    // 文字块内直接按下时交给浏览器原生选中文字；移动文字块改拖顶部的移动把手。
    if (element.kind === 'text' && (event.target as HTMLElement).closest('.layout-text')) return;
    event.preventDefault();
    event.stopPropagation();
    const box = boxOf(element);
    dragRef.current = {
      id: element.id,
      startX: event.clientX,
      startY: event.clientY,
      origX: box.x,
      origY: box.y,
      boxW: box.w,
      boxH: box.h,
      width: canvas.width,
      height: canvas.height,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setSelectedElementId(element.id);
  };

  const onDragMove = (event: React.PointerEvent<HTMLDivElement>, element: AlbumLayoutElement) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== element.id) return;
    const dx = (event.clientX - drag.startX) / drag.width;
    const dy = (event.clientY - drag.startY) / drag.height;
    // 用画面自身的宽高夹位置；照片允许越出页边，阅读与导出时再裁到页内
    const pos = clampPosition(
      drag.origX + dx,
      drag.origY + dy,
      drag.boxW,
      drag.boxH,
      element.kind === 'photo',
    );
    updateElement(element.id, { x: pos.x, y: pos.y, w: drag.boxW, h: drag.boxH });
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  /** 照片拖四角等比缩放；文字拖四角自由改宽高。 */
  const startResize = (event: React.PointerEvent<HTMLSpanElement>, element: AlbumLayoutElement) => {
    const corner = (event.currentTarget.dataset.corner as ResizeCorner | undefined) ?? 'se';
    const photo = element.kind === 'photo' && element.photoId ? knownPhotos[element.photoId] : undefined;
    const canvas = (event.currentTarget.closest('.layout-canvas') as HTMLElement | null)?.getBoundingClientRect();
    if (!canvas) return;
    if (element.kind === 'photo' && (!photo || photo.width <= 0 || photo.height <= 0)) return;
    event.preventDefault();
    event.stopPropagation();
    const box = boxOf(element);
    resizeRef.current = {
      id: element.id,
      kind: element.kind,
      corner,
      startX: event.clientX,
      startY: event.clientY,
      box: { x: box.x, y: box.y, w: box.w, h: box.h },
      aspect: photo && photo.height > 0 ? photo.width / photo.height : 1,
      pageRatio: pageRatioValue,
      canvasW: canvas.width,
      canvasH: canvas.height,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setSelectedElementId(element.id);
  };

  const onResizeMove = (event: React.PointerEvent<HTMLSpanElement>, element: AlbumLayoutElement) => {
    const resize = resizeRef.current;
    if (!resize || resize.id !== element.id) return;
    const deltaW = (event.clientX - resize.startX) / resize.canvasW;
    const deltaH = (event.clientY - resize.startY) / resize.canvasH;
    if (resize.kind === 'text') {
      updateElement(element.id, resizeTextBox(resize.box, resize.corner, deltaW, deltaH));
      return;
    }
    // 右下角沿用原来的左上锚点缩放，其余三个角按对角锚点等比缩放。
    if (resize.corner === 'se') {
      updateElement(
        element.id,
        scalePhotoBox(resize.box, resize.aspect, deltaW, deltaH, undefined, resize.pageRatio, true),
      );
      return;
    }
    updateElement(
      element.id,
      resizePhotoBoxAnchored(
        resize.box,
        resize.aspect,
        resize.corner,
        deltaW,
        deltaH,
        undefined,
        resize.pageRatio,
        true,
      ),
    );
  };

  const resizeHandles: ResizeCorner[] = ['nw', 'ne', 'sw', 'se'];

  const endResize = () => {
    resizeRef.current = null;
  };

  const addPhotoToPage = (photoId: string) => {
    if (!photoId) return;
    const page = layoutPages?.[layoutPageIndex];
    const photo = knownPhotos[photoId];
    const aspect = photo && photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 1;
    // 所有元素都是障碍：照片用收框后的实际画面，文字用自身框，避免新照片压住文字。
    const obstacles = (page?.elements ?? []).map((el) => boxOf(el));
    const slot = planPhotoPlacement(obstacles, aspect, pageRatioValue);
    if (!slot) {
      toast('本页已排不下完整照片，请先挪动或缩小已有照片/文字，或换一页');
      return;
    }
    const element: AlbumLayoutElement = {
      id: newElementId('photo'),
      kind: 'photo',
      photoId,
      ...slot,
    };
    setLayoutPages((prev) =>
      prev
        ? prev.map((page, index) =>
            index !== layoutPageIndex ? page : { ...page, elements: [...page.elements, element] },
          )
        : prev,
    );
    setSelectedElementId(element.id);
  };

  const addTextToPage = () => {
    const element: AlbumLayoutElement = {
      id: newElementId('text'),
      kind: 'text',
      text: '在这里写一段文字',
      role: 'body',
      x: 0.1,
      y: 0.72,
      w: 0.8,
      h: 0.18,
    };
    setLayoutPages((prev) =>
      prev
        ? prev.map((page, index) =>
            index !== layoutPageIndex ? page : { ...page, elements: [...page.elements, element] },
          )
        : prev,
    );
    setSelectedElementId(element.id);
  };

  const addTextOnlyPage = () => {
    const pages = layoutPages ?? makeLayout();
    const text: AlbumLayoutElement = {
      id: newElementId('text'),
      kind: 'text',
      text: '这一页只放文字',
      role: 'body',
      x: 0.12,
      y: 0.4,
      w: 0.76,
      h: 0.2,
    };
    const page: AlbumLayoutPage = { id: newElementId('page'), template: 'free', elements: [text] };
    // 新页插在当前选中页的下一页，而不是永远追加到最后
    const at = Math.min(layoutPageIndex + 1, pages.length);
    setLayoutPages(insertAt(pages, at, page));
    setLayoutPageIndex(at);
    setSelectedElementId(text.id);
  };

  const addBlankPage = () => {
    const pages = layoutPages ?? makeLayout();
    const page: AlbumLayoutPage = { id: newElementId('page'), template: 'free', elements: [] };
    const at = Math.min(layoutPageIndex + 1, pages.length);
    setLayoutPages(insertAt(pages, at, page));
    setLayoutPageIndex(at);
    setSelectedElementId(null);
  };

  /** 拖拽缩略框调整页序，并让选中状态跟着原来那一页走。 */
  const reorderPage = (from: number | null, to: number) => {
    if (!layoutPages || from === null || from === to) return;
    const activeId = layoutPages[layoutPageIndex]?.id ?? null;
    const next = moveItem(layoutPages, from, to);
    if (next === layoutPages) return;
    setLayoutPages(next);
    if (activeId) {
      const nextIndex = next.findIndex((page) => page.id === activeId);
      if (nextIndex >= 0) setLayoutPageIndex(nextIndex);
    }
  };

  const removePage = () => {
    if (!layoutPages || layoutPageIndex === 0) return;
    const next = layoutPages.filter((_, index) => index !== layoutPageIndex);
    setLayoutPages(next);
    setLayoutPageIndex(Math.min(layoutPageIndex, next.length - 1));
    setSelectedElementId(null);
  };

  const removeElement = (elementId: string) => {
    setLayoutPages((prev) =>
      prev
        ? prev.map((page, index) =>
            index !== layoutPageIndex
              ? page
              : { ...page, elements: page.elements.filter((el) => el.id !== elementId) },
          )
        : prev,
    );
    setSelectedElementId(null);
  };

  const resetLayout = () => {
    if (layoutPages && !window.confirm('按当前照片和风格重新生成排版？已拖动的位置会被覆盖。')) return;
    setLayoutPages(makeLayout());
    setLayoutPageIndex(0);
    setSelectedElementId(null);
  };

  const save = async () => {
    if (ids.length === 0) {
      setStep(1);
      toast('先选一张照片', 'error');
      return;
    }
    if (!title.trim()) {
      setStep(6);
      toast('给影集起个标题', 'error');
      return;
    }
    setSaving(true);
    try {
      if (isEdit && id) {
        await api.updateAlbum(id, {
          title: title.trim(),
          photoIds: ids,
          coverPhotoId: coverId,
          stylePreset: style,
          typography: typo,
          layout: layoutPages,
          pageRatio,
          coverPreset,
          coverColor,
          coverColors,
          spineTexts,
          paper,
        });
        await queryClient.invalidateQueries();
        toast('影集已更新');
        navigate(`/albums/${id}`);
      } else {
        const album = await api.createAlbum({
          title: title.trim(),
          photoIds: ids,
          coverPhotoId: coverId ?? undefined,
          stylePreset: style,
          typography: typo,
          layout: layoutPages,
          pageRatio,
          coverPreset,
          coverColor,
          coverColors,
          spineTexts,
          paper,
        });
        await queryClient.invalidateQueries();
        toast('影集已生成');
        navigate(`/albums/${album.id}`);
      }
    } catch (err) {
      toast((err as ApiError).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  if (isEdit && albumQuery.isLoading) {
    return (
      <div className="page">
        <div className="center-note">
          <span className="spinner" />
        </div>
      </div>
    );
  }

  const canNext = step < 6;
  const currentPage = layoutPages?.[layoutPageIndex];
  const selectedElement = currentPage?.elements.find((el) => el.id === selectedElementId);
  // 内页纸张默认跟随封面预设，用户单独覆盖后以覆盖为准。
  const resolvedPaper = resolveAlbumPaper({ paper, coverPreset });
  // 封面多区域调色：只改当前区域，未改动区域沿用预设颜色。
  const coverRegions = coverTintRegions(coverPreset);
  const activeRegion = coverRegions.find((region) => region.id === coverRegion) ?? coverRegions[0];
  const resolvedCoverColors = resolveCoverRegionColors({ coverColor, coverPreset, coverColors });
  const activeRegionColor = resolvedCoverColors[activeRegion.id] ?? activeRegion.color;

  const setRegionColor = (color: string) => {
    setCoverColors((prev) => ({ ...(prev ?? {}), [`${coverPreset}:${activeRegion.id}`]: color }));
    // 底色继续写回 coverColor，书架、阅读页与 PDF 的旧字段保持一致。
    if (activeRegion.id === 'base') setCoverColor(color);
  };

  const resetRegionColor = () => {
    if (activeRegion.id === 'base') setCoverColor(null);
    setCoverColors((prev) => {
      if (!prev) return null;
      const next = { ...prev };
      delete next[`${coverPreset}:${activeRegion.id}`];
      delete next[activeRegion.id];
      return Object.keys(next).length > 0 ? next : null;
    });
  };

  return (
    <div className="page editor-page">
      <div className="page-inner editor-inner">
        <header className="editor-head">
          <div>
            <p className="eyebrow">影集 · {isEdit ? '编辑' : '新建'}</p>
            <h1>{isEdit ? '修改这本册子' : '做一本册子'}</h1>
          </div>
          <div className="editor-head-actions">
            <Link to={isEdit && id ? `/albums/${id}` : '/albums'} className="btn text small">
              取消
            </Link>
          </div>
        </header>

        <nav className="steps" aria-label="编辑步骤">
          {STEPS.map((label, index) => {
            const number = index + 1;
            return (
              <button
                key={label}
                className={`step ${step === number ? 'active' : ''} ${step > number ? 'done' : ''}`}
                onClick={() => setStep(number)}
              >
                <i>{step > number ? '✓' : number}</i>
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="editor-body">
          {step === 1 && (
            <section className="editor-panel">
              <div className="panel-head">
                <h2>选照片</h2>
                <button className="btn ghost small" onClick={pickPhotos}>
                  {ids.length > 0 ? '重新选择' : '打开照片库'}
                </button>
              </div>
              {ids.length === 0 ? (
                <button className="pick-empty" onClick={pickPhotos}>
                  <span>＋</span>
                  从照片库挑选照片
                </button>
              ) : (
                <div className="pick-grid">
                  {orderedPhotos.map((photo) => (
                    <div className="pick-cell" key={photo.id}>
                      <img src={thumbUrl(photo, '240')} alt={photo.originalName} />
                    </div>
                  ))}
                </div>
              )}
              <p className="muted small">已选 {ids.length} 张。同一张照片只会存一份，影集只是引用它。</p>
            </section>
          )}

          {step === 2 && (
            <section className="editor-panel">
              <div className="panel-head">
                <h2>排顺序</h2>
                <button className="btn ghost small" onClick={sortByTakenAt}>
                  按拍摄时间排序
                </button>
              </div>
              <p className="muted small">拖动照片调整阅读顺序；单击照片可直接输入它要排在第几位。</p>
              <div className="order-grid">
                {orderedPhotos.map((photo, index) => (
                  <div
                    key={photo.id}
                    className={`order-thumb ${posEdit?.id === photo.id ? 'editing' : ''}`}
                    draggable={posEdit?.id !== photo.id}
                    onDragStart={() => {
                      dragIndex.current = index;
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragIndex.current !== null) move(dragIndex.current, index);
                      dragIndex.current = null;
                    }}
                    onClick={() => {
                      if (posEdit) return;
                      setPosEdit({ id: photo.id, value: String(index + 1) });
                    }}
                    title="拖动排序，或单击输入位置"
                  >
                    <img src={thumbUrl(photo, '240')} alt={photo.originalName} />
                    {posEdit?.id === photo.id ? (
                      <input
                        className="order-pos-input"
                        type="number"
                        min={1}
                        max={orderedPhotos.length}
                        value={posEdit.value}
                        autoFocus
                        aria-label="输入新的位置"
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setPosEdit({ id: photo.id, value: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') e.currentTarget.blur();
                          if (e.key === 'Escape') setPosEdit(null);
                        }}
                        onBlur={() => applyPosition(photo.id, posEdit.value)}
                      />
                    ) : (
                      <span className="order-badge">{index + 1}</span>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {step === 3 && (
            <section className="editor-panel">
              <div className="panel-head">
                <h2>选风格</h2>
              </div>
              <p className="muted small">四套预设，用已选照片实时套用预览。</p>
              <div className="style-grid">
                {(Object.keys(STYLE_PRESETS) as AlbumStyle[]).map((key) => {
                  const preset = STYLE_PRESETS[key];
                  return (
                    <button
                      key={key}
                      className={`style-card ${style === key ? 'selected' : ''}`}
                      onClick={() => setStyle(key)}
                    >
                      <div
                        className="style-preview"
                        style={{
                          background: preset.background,
                          color: preset.ink,
                          // 预览画幅跟随所选页面比例，选了横版 / 方形就不再显示竖版
                          aspectRatio: pageRatioCss(pageRatio),
                        }}
                      >
                        {orderedPhotos[0] ? (
                          <img src={thumbUrl(orderedPhotos[0], '640')} alt="" />
                        ) : (
                          <span className="preview-blank" />
                        )}
                        <div className="preview-caption" style={{ color: preset.ink }}>
                          {preset.label} · {title || '未命名'}
                        </div>
                      </div>
                      <div className="style-meta">
                        <h3>{preset.label}</h3>
                        <p className="muted small">{preset.description}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
              <div className="field" style={{ marginTop: 24 }}>
                <span>页面比例</span>
                <div className="chips">
                  {(Object.keys(PAGE_RATIOS) as AlbumPageRatio[]).map((ratio) => (
                    <button
                      key={ratio}
                      className={`chip ${pageRatio === ratio ? 'active' : ''}`}
                      title={PAGE_RATIOS[ratio].description}
                      onClick={() => setPageRatio(ratio)}
                    >
                      {PAGE_RATIOS[ratio].label}
                    </button>
                  ))}
                </div>
                <p className="muted small">只改变页面画幅与阅读器的形状，不影响已排好的元素位置。</p>
              </div>
            </section>
          )}

          {step === 4 && (
            <section className="editor-panel">
              <div className="panel-head">
                <h2>配封面</h2>
              </div>
              <p className="muted small">封面是影集在书架上的样子。</p>
              <div className="cover-layout">
                <AlbumCover
                  preset={coverPreset}
                  title={title}
                  photoId={coverId}
                  photoCount={ids.length}
                  photoSize="original"
                  pageRatio={pageRatio}
                  themeColors={resolvedCoverColors}
                  typography={typo}
                  textBlocks={coverPreviewBlocks}
                  className="cover-preview-art"
                />
                <div className="cover-choices">
                  {orderedPhotos.map((photo) => (
                    <button
                      key={photo.id}
                      className={`cover-choice ${coverId === photo.id ? 'selected' : ''}`}
                      onClick={() => setCoverId(photo.id)}
                    >
                      <img src={thumbUrl(photo, '240')} alt="" />
                    </button>
                  ))}
                </div>
              </div>
              <div className="field" style={{ marginTop: 22 }}>
                <span>封面版式</span>
                <div className="cover-presets">
                  {COVER_PRESET_IDS.map((presetId) => (
                    <button
                      key={presetId}
                      className={`cover-preset ${coverPreset === presetId ? 'active' : ''}`}
                      title={COVER_PRESETS[presetId].description}
                      onClick={() => setCoverPreset(presetId)}
                    >
                      <AlbumCover
                        preset={presetId}
                        title={title}
                        photoId={coverId}
                        photoCount={ids.length}
                        pageRatio={pageRatio}
                        typography={typo}
                        textBlocks={coverPreviewBlocks}
                        className="cover-preset-thumb"
                      />
                      <span>{COVER_PRESETS[presetId].label}</span>
                    </button>
                  ))}
                </div>
                <p className="muted small">
                  封面文字全部是独立文本框，可在第 5 步修改内容、字体字号与位置，也可以增删。
                </p>
              </div>
              <div className="field" style={{ marginTop: 22 }}>
                <span>封面主题色</span>
                {coverRegions.length > 1 ? (
                  <>
                    <div className="chips cover-tint-regions">
                      {coverRegions.map((region) => (
                        <button
                          key={region.id}
                          className={`chip ${activeRegion.id === region.id ? 'active' : ''}`}
                          onClick={() => setCoverRegion(region.id)}
                        >
                          <span
                            className="cover-tint-dot"
                            style={{ background: resolvedCoverColors[region.id] ?? region.color }}
                          />
                          {region.label}
                        </button>
                      ))}
                    </div>
                    <p className="muted small">
                      这套版式有多个颜色区域，先选择要改的区域，再调整这一块的颜色，其他区域保持原样。
                    </p>
                  </>
                ) : (
                  <p className="muted small">这套版式只有一块底色。</p>
                )}
                <div className="cover-tone-row">
                  <ColorPicker
                    value={activeRegionColor}
                    onChange={setRegionColor}
                    label={`封面${activeRegion.label}`}
                  />
                  <div className="cover-tone-hint">
                    <span className="cover-tone-chip" style={{ background: activeRegionColor }} />
                    <button
                      type="button"
                      className="btn ghost small"
                      disabled={
                        !coverColors?.[`${coverPreset}:${activeRegion.id}`] &&
                        !(activeRegion.id === 'base' && coverColor !== null)
                      }
                      onClick={resetRegionColor}
                    >
                      恢复该区域默认
                    </button>
                  </div>
                </div>
                <p className="muted small">
                  主题色只作用于当前选中版式的主预览；其他版式的缩略图保持各自预设颜色。
                </p>
              </div>
              <div className="field" style={{ marginTop: 22 }}>
                <span>内页纸张</span>
                <div className="paper-choices">
                  <button
                    className={`paper-choice ${paper === null ? 'active' : ''}`}
                    onClick={() => setPaper(null)}
                  >
                    <span
                      className="paper-swatch"
                      style={{ background: COVER_PAPER[coverPreset].background, color: COVER_PAPER[coverPreset].ink }}
                    >
                      跟随封面
                    </span>
                    <i>随封面预设</i>
                  </button>
                  {PAPER_CHOICES.map((choice) => {
                    const active =
                      paper?.background === choice.paper.background && paper?.ink === choice.paper.ink;
                    return (
                      <button
                        key={choice.key}
                        className={`paper-choice ${active ? 'active' : ''}`}
                        onClick={() => setPaper({ ...choice.paper })}
                      >
                        <span
                          className="paper-swatch"
                          style={{ background: choice.paper.background, color: choice.paper.ink }}
                        >
                          {choice.label}
                        </span>
                        <i>{choice.label}</i>
                      </button>
                    );
                  })}
                </div>
                <p className="muted small">
                  内页默认沿用封面预设的底色与墨色；想换一种纸，可在这里单独覆盖。
                </p>
              </div>
            </section>
          )}

          {step === 5 && (
            <section className="editor-panel">
              <div className="panel-head">
                <h2>排版</h2>
                <button className="btn ghost small" onClick={resetLayout}>
                  按当前照片重新生成
                </button>
              </div>
              <p className="muted small">
                拖动照片或文字改变位置；一页可以放多张照片，也可以只放文字。单击元素后可在左侧修改内容。
              </p>
              {!layoutPages || !currentPage ? (
                <button className="btn" onClick={resetLayout}>
                  生成可编辑排版
                </button>
              ) : (
                <div className="layout-studio">
                  <aside className="layout-side">
                    <div className="layout-pages">
                      {layoutPages.map((page, index) => (
                        <button
                          key={page.id}
                          className={`layout-page-tab ${index === layoutPageIndex ? 'active' : ''}`}
                          draggable
                          title="拖动调整页顺序"
                          onDragStart={() => {
                            pageDragIndex.current = index;
                          }}
                          onDragEnd={() => {
                            pageDragIndex.current = null;
                          }}
                          onDragOver={(event) => event.preventDefault()}
                          onDrop={() => reorderPage(pageDragIndex.current, index)}
                          onClick={() => {
                            setLayoutPageIndex(index);
                            setSelectedElementId(null);
                          }}
                        >
                          <span>{index === 0 ? '封面' : `第 ${index + 1} 页`}</span>
                          <i>
                            自由排版 · {page.elements.filter((el) => el.kind === 'photo').length} 图
                          </i>
                        </button>
                      ))}
                    </div>
                    <div className="layout-page-tools">
                      <button className="btn ghost small" onClick={addTextOnlyPage}>
                        ＋ 文字页
                      </button>
                      <button className="btn ghost small" onClick={addBlankPage}>
                        ＋ 空白页
                      </button>
                      <button className="btn ghost small" disabled={layoutPageIndex === 0} onClick={removePage}>
                        删除本页
                      </button>
                    </div>
                    <div className="field layout-photo-field">
                      <span>往本页加照片</span>
                      {orderedPhotos.length === 0 ? (
                        <p className="muted small">还没有照片，先回到第 1 步挑几张。</p>
                      ) : (
                        <div className="layout-photo-picker">
                          {orderedPhotos.map((photo) => (
                            <button
                              key={photo.id}
                              className="layout-photo-option"
                              title={`${photo.originalName} · 点击加到本页`}
                              aria-label={`把 ${photo.originalName} 加到本页`}
                              onClick={() => addPhotoToPage(photo.id)}
                            >
                              <img src={thumbUrl(photo, '240')} alt={photo.originalName} />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <button className="btn ghost small" onClick={addTextToPage}>
                      ＋ 文字
                    </button>
                  </aside>

                  <div className="layout-canvas-wrap">
                    <div
                      className={`layout-canvas ratio-${pageRatio} template-${activeTemplate} ${
                        layoutPageIndex === 0 ? `cover-page cover-${normalizeCoverPreset(coverPreset)}` : ''
                      }`.trim()}
                      data-template={activeTemplate}
                      style={{
                        // 封面页与阅读页共用预设底色；内页仍用纸张色。
                        background:
                          layoutPageIndex === 0
                            ? resolvedCoverColors.base
                            : resolvedPaper.background,
                        color: resolvedPaper.ink,
                        aspectRatio: pageRatioCss(pageRatio),
                      }}
                      onClick={() => setSelectedElementId(null)}
                    >
                      {layoutPageIndex === 0 && <CoverWash />}
                      {currentPage.elements.map((element) => {
                        const box = boxOf(element);
                        const gradient = wallGradientCss(element.colorGradient);
                        return (
                        <div
                          key={element.id}
                          data-element-id={element.id}
                          className={`layout-el ${element.kind} ${
                            selectedElementId === element.id ? 'selected' : ''
                          }`}
                          style={{
                            left: `${box.x * 100}%`,
                            top: `${box.y * 100}%`,
                            width: `${box.w * 100}%`,
                            height: `${box.h * 100}%`,
                          }}
                          onPointerDown={(event) => startDrag(event, element)}
                          onPointerMove={(event) => onDragMove(event, element)}
                          onPointerUp={endDrag}
                          onPointerCancel={endDrag}
                          onClick={(event) => {
                            event.stopPropagation();
                            setSelectedElementId(element.id);
                          }}
                        >
                          {element.kind === 'photo' && element.photoId ? (
                            // 排版的画面就是导出时的画面：直接用原图，不裁切不压比例
                            <img src={`/media/original/${element.photoId}`} alt="" draggable={false} />
                          ) : (
                            <span
                              className={`layout-text ${element.role === 'title' ? 'title' : 'body'}`}
                              style={{
                                color: gradient ? 'transparent' : element.color,
                                ...(gradient
                                  ? {
                                      backgroundImage: gradient,
                                      WebkitBackgroundClip: 'text',
                                      backgroundClip: 'text',
                                    }
                                  : {}),
                                fontFamily: fontStack(element.fontFamily ?? typo.titleFont),
                                fontWeight: element.bold ? 700 : 400,
                                fontSize: `${textFontSize({
                                  role: element.role ?? 'body',
                                  fontSize: element.fontSize,
                                })}cqw`,
                                ...textFlowStyle(textFlow(typo)),
                              }}
                            >
                              {element.text ? (
                                <RichText text={element.text} fontRuns={element.fontRuns} />
                              ) : (
                                '（空文字）'
                              )}
                            </span>
                          )}
                          {element.kind === 'text' && selectedElementId === element.id ? (
                            <span
                              className="layout-move"
                              aria-label="拖动文字块"
                              title="拖动文字块"
                              onPointerDown={(event) => startDrag(event, element)}
                            />
                          ) : null}
                          {selectedElementId === element.id
                            ? resizeHandles.map((corner) => (
                                <span
                                  key={corner}
                                  className="layout-resize"
                                  data-corner={corner}
                                  aria-label={
                                    element.kind === 'text'
                                      ? `拖动调整文字框 ${corner}`
                                      : `拖动调整照片大小 ${corner}`
                                  }
                                  onPointerDown={(event) => startResize(event, element)}
                                  onPointerMove={(event) => onResizeMove(event, element)}
                                  onPointerUp={endResize}
                                  onPointerCancel={endResize}
                                />
                              ))
                            : null}
                        </div>
                        );
                      })}
                      {currentPage.elements.length === 0 && (
                        <p className="layout-empty">这一页是空的，从左侧加照片或文字。</p>
                      )}
                    </div>
                    <p className="muted small layout-canvas-foot">
                      {layoutPageIndex === 0 ? '封面' : `第 ${layoutPageIndex + 1} 页`} ·{' '}
                      {currentPage.elements.length} 个元素 · 位置会随影集一起保存
                    </p>

                    {selectedElement ? (
                      <div className="layout-inspector layout-inspector-inline">
                        {selectedElement.kind === 'text' ? (
                          <>
                            <div className="layout-inspect-main">
                            <div className="field layout-inspect-text">
                              <span>文字内容</span>
                              <textarea
                                className="textarea"
                                ref={(el) => {
                                  textAreaRef.current = el;
                                  if (el) textAreaElementIdRef.current = selectedElement.id;
                                }}
                                style={{ height: textBoxHeight }}
                                value={selectedElement.text ?? ''}
                                onSelect={(event) => recordTextSelection(selectedElement.id, event.currentTarget)}
                                onKeyUp={(event) => recordTextSelection(selectedElement.id, event.currentTarget)}
                                onMouseUp={(event) => recordTextSelection(selectedElement.id, event.currentTarget)}
                                onBlur={(event) => recordTextSelection(selectedElement.id, event.currentTarget)}
                                onChange={(event) => {
                                  const next = event.target.value;
                                  updateElement(selectedElement.id, {
                                    text: next,
                                    fontRuns: retargetFontRuns(
                                      selectedElement.text ?? '',
                                      next,
                                      selectedElement.fontRuns,
                                    ),
                                  });
                                }}
                              />
                              <span
                                className="layout-textarea-grip"
                                role="separator"
                                aria-label="拖动下边框调整文字内容框高度"
                                title="拖动下边框调整高度"
                                onPointerDown={(event) => {
                                  event.preventDefault();
                                  event.currentTarget.setPointerCapture(event.pointerId);
                                  textBoxResizeRef.current = {
                                    startY: event.clientY,
                                    startHeight: textBoxHeight,
                                  };
                                }}
                                onPointerMove={(event) => {
                                  const state = textBoxResizeRef.current;
                                  if (!state) return;
                                  setTextBoxHeight(
                                    clampTextBoxHeight(state.startHeight, event.clientY - state.startY),
                                  );
                                }}
                                onPointerUp={(event) => {
                                  textBoxResizeRef.current = null;
                                  event.currentTarget.releasePointerCapture(event.pointerId);
                                }}
                                onPointerCancel={() => {
                                  textBoxResizeRef.current = null;
                                }}
                              />
                            </div>
                            <div className="field layout-text-flow">
                              <span>文字排列</span>
                              <div className="chips">
                                {(['ltr', 'rtl'] as const).map((direction) => (
                                  <button
                                    key={direction}
                                    className={`chip ${(typo.textDirection ?? 'ltr') === direction ? 'active' : ''}`}
                                    onClick={() => setTypo((prev) => ({ ...prev, textDirection: direction }))}
                                  >
                                    {direction === 'ltr' ? '从左到右' : '从右到左'}
                                  </button>
                                ))}
                                {(['horizontal', 'vertical'] as const).map((orientation) => (
                                  <button
                                    key={orientation}
                                    className={`chip ${(typo.textOrientation ?? 'horizontal') === orientation ? 'active' : ''}`}
                                    onClick={() => setTypo((prev) => ({ ...prev, textOrientation: orientation }))}
                                  >
                                    {orientation === 'horizontal' ? '横排' : '竖排'}
                                  </button>
                                ))}
                                {(['top', 'bottom'] as const).map((align) => (
                                  <button
                                    key={align}
                                    className={`chip ${(typo.textVerticalAlign ?? 'top') === align ? 'active' : ''}`}
                                    onClick={() => setTypo((prev) => ({ ...prev, textVerticalAlign: align }))}
                                  >
                                    {align === 'top' ? '上对齐' : '下对齐'}
                                  </button>
                                ))}
                              </div>
                              <p className="muted small">写作方向、横/竖排与上/下对齐会同步到阅读页与 PDF。</p>
                            </div>
                            </div>
                            <div className="layout-inspect-side">
                            <div className="field layout-inspect-font">
                              <span>字体</span>
                              <div className="chips">
                                <button
                                  className={`chip ${(selectedElement.fontFamily ?? typo.titleFont) === 'serif' ? 'active' : ''}`}
                                  onMouseDown={(event) => event.preventDefault()}
                                  onClick={() => applyFontFamily(selectedElement.id, 'serif')}
                                >
                                  衬线
                                </button>
                                <button
                                  className={`chip ${(selectedElement.fontFamily ?? typo.titleFont) === 'sans' ? 'active' : ''}`}
                                  onMouseDown={(event) => event.preventDefault()}
                                  onClick={() => applyFontFamily(selectedElement.id, 'sans')}
                                >
                                  无衬线
                                </button>
                                <button
                                  className={`chip chip-bold ${selectedElement.bold ? 'active' : ''}`}
                                  aria-pressed={selectedElement.bold === true}
                                  aria-label="文字加粗"
                                  onMouseDown={(event) => event.preventDefault()}
                                  onClick={() => toggleBold(selectedElement.id)}
                                >
                                  加粗
                                </button>
                              </div>
                              <FontPicker
                                value={selectedElement.fontFamily ?? typo.titleFont}
                                onChange={(fontFamily) => applyFontFamily(selectedElement.id, fontFamily)}
                              />
                            </div>
                            <div className="field layout-inspect-style">
                              <span>
                                字号 ·{' '}
                                {selectedElement.fontSize ??
                                  (selectedElement.role === 'title'
                                    ? DEFAULT_TITLE_FONT_SIZE
                                    : DEFAULT_BODY_FONT_SIZE)}
                                %
                              </span>
                              <input
                                type="range"
                                className="layout-font-slider"
                                aria-label="文字字号"
                                min={TEXT_FONT_SIZE_MIN}
                                max={TEXT_FONT_SIZE_MAX}
                                step={0.1}
                                value={
                                  selectedElement.fontSize ??
                                  (selectedElement.role === 'title'
                                    ? DEFAULT_TITLE_FONT_SIZE
                                    : DEFAULT_BODY_FONT_SIZE)
                                }
                                onChange={(event) =>
                                  updateElement(selectedElement.id, { fontSize: Number(event.target.value) })
                                }
                              />
                            </div>
                            <AlbumTextColorField
                              color={selectedElement.color ?? resolvedPaper.ink}
                              fallbackColor={resolvedPaper.ink}
                              gradient={selectedElement.colorGradient}
                              onChange={(patch) => updateElement(selectedElement.id, patch)}
                            />
                            </div>
                          </>
                        ) : (
                          <p className="muted small">
                            拖动照片调整位置；拖四个角可以等比例改变大小，照片不会被拉伸。
                          </p>
                        )}
                        <button className="btn text small" onClick={() => removeElement(selectedElement.id)}>
                          删除这个元素
                        </button>
                      </div>
                    ) : (
                      <p className="muted small">点一下页面里的照片或文字，就能在这里修改。</p>
                    )}
                  </div>
                </div>
              )}
            </section>
          )}

          {step === 6 && (
            <section className="editor-panel">
              <div className="panel-head">
                <h2>生成</h2>
              </div>
              <div className="final-grid">
                <div className="final-form">
                  <div className="field">
                    <span>影集标题</span>
                    <input
                      className="input"
                      value={title}
                      maxLength={40}
                      placeholder="例如：八月在海边"
                      onChange={(e) => {
                        const value = e.target.value;
                        setTitle(value);
                        setLayoutPages((prev) =>
                          prev
                            ? prev.map((page, index) =>
                                index === 0
                                  ? {
                                      ...page,
                                      elements: page.elements.map((el) =>
                                        el.role === 'title' ? { ...el, text: value } : el,
                                      ),
                                    }
                                  : page,
                              )
                            : prev,
                        );
                      }}
                    />
                  </div>
                  <dl className="final-summary">
                    <div>
                      <dt>照片</dt>
                      <dd>{ids.length} 张</dd>
                    </div>
                    <div>
                      <dt>风格</dt>
                      <dd>{STYLE_PRESETS[style].label}</dd>
                    </div>
                  </dl>
                  <button className="btn" disabled={saving} onClick={() => void save()}>
                    {saving ? '正在写入…' : isEdit ? '保存修改' : '生成影集'}
                  </button>
                </div>
                <AlbumCover
                  preset={coverPreset}
                  title={title}
                  photoId={coverId}
                  photoCount={ids.length}
                  photoSize="original"
                  pageRatio={pageRatio}
                  themeColors={resolvedCoverColors}
                  typography={typo}
                  textBlocks={coverPreviewBlocks}
                  className="cover-preview-art small"
                />
              </div>
            </section>
          )}
        </div>

        <footer className="editor-foot">
          <button className="btn ghost small" disabled={step === 1} onClick={() => setStep((s) => Math.max(1, s - 1))}>
            上一步
          </button>
          <span className="muted small">
            {step} / 6 · {ids.length} 张照片
          </span>
          <button
            className="btn small"
            disabled={!canNext}
            onClick={() => setStep((s) => Math.min(6, s + 1))}
          >
            下一步
          </button>
        </footer>
      </div>
    </div>
  );
}
