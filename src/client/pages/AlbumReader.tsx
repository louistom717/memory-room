import { useCallback, useEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../api.ts';
import { useApp } from '../state.ts';
import { STYLE_PRESETS, normalizePageRatio, spreadRatioCss } from '../../shared/albumLayout.ts';
import { normalizeCoverPreset } from '../../shared/coverPresets.ts';
import AlbumCover from '../components/AlbumCover.tsx';
import type { AlbumPage, StylePreset } from '../../shared/albumLayout.ts';
import {
  BOUNCE_EASING,
  TURN_DURATION,
  TURN_EASING,
  TURN_STRIP_COUNT,
  completeDuration,
  curlStripAngles,
  curlTiltY,
  dragProgress,
  dragVerticalCurl,
  pageCurl,
  readerClickZone,
  readerHitZone,
  settleDuration,
  shouldCompleteTurn,
  zoneDirection,
} from '../../shared/readerGesture.ts';
import type { TurnDirection } from '../../shared/readerGesture.ts';
import { playPaperTurn } from '../lib/paperSound.ts';
import type { Album } from '../../shared/types.ts';
import { maxSpreadOf, spreadAt, spreadDuringTurn } from '../../shared/albumSpread.ts';
import { formatShortDate } from '../lib/format.ts';
import '../styles/albums.css';

/** 一页的全部内容，阅读页与翻页动画共用，保证翻动过程中画面一致。 */
function PageSheet({
  album,
  page,
  presetStyle,
  onOpenPhoto,
}: {
  album: Album;
  page: AlbumPage | null;
  presetStyle: StylePreset;
  onOpenPhoto: (photoId: string) => void;
}) {
  if (!page) {
    return <div className="reader-page reader-page-blank" />;
  }

  const textLayers = (page.textBlocks ?? []).map((block) => (
    <div
      key={block.id}
      className={`reader-text ${block.role}`}
      style={{
        left: `${block.x * 100}%`,
        top: `${block.y * 100}%`,
        width: `${block.w * 100}%`,
        height: `${block.h * 100}%`,
        fontFamily:
          (block.fontFamily ?? album.typography.titleFont) === 'serif' ? 'var(--serif)' : 'var(--sans)',
        fontSize: block.fontSize ? `${block.fontSize}cqw` : undefined,
        color: block.color ?? presetStyle.ink,
      }}
    >
      {block.text}
    </div>
  ));

  return (
    <div
      className={`reader-page ${page.kind === 'cover' ? 'reader-page-cover' : ''}`.trim()}
      style={{
        // 内页统一纯白哑光纸，风格预设只决定墨色与封面装帧
        background: page.kind === 'cover' ? presetStyle.background : '#ffffff',
        color: presetStyle.ink,
      }}
    >
      {page.kind === 'cover' ? (
        <AlbumCover
          preset={normalizeCoverPreset(album.coverPreset)}
          title={album.title}
          photoId={album.coverPhotoId ?? album.photoIds[0]}
          photoCount={album.photoIds.length}
          textBlocks={page.textBlocks}
        />
      ) : (
        <>
          {page.blocks.map((block) => (
            <button
              key={block.photoId}
              className="reader-photo"
              style={{
                left: `${block.x * 100}%`,
                top: `${block.y * 100}%`,
                width: `${block.w * 100}%`,
                height: `${block.h * 100}%`,
              }}
              onClick={(event) => {
                event.stopPropagation();
                onOpenPhoto(block.photoId);
              }}
            >
              <img src={`/media/thumb/${block.photoId}/1600`} alt="" />
            </button>
          ))}
          {page.blocks.some((b) => b.noteText) && (
            <div
              className={`reader-caption ${album.typography.bodySize}`}
              style={{
                top:
                  album.typography.bodyPosition === 'top'
                    ? '2.5%'
                    : `${Math.min(0.92, page.captionY) * 100}%`,
                fontFamily: album.typography.titleFont === 'serif' ? 'var(--serif)' : 'var(--sans)',
              }}
            >
              {page.blocks
                .filter((block) => block.noteText)
                .map((block) => (
                  <p key={block.photoId}>{block.noteText}</p>
                ))}
            </div>
          )}
          {textLayers}
        </>
      )}
      {page.kind !== 'cover' && <span className="reader-page-number">{page.pageNumber}</span>}
    </div>
  );
}

interface TurnState {
  /** 起始摊序号 */
  from: number;
  dir: TurnDirection;
  progress: number;
  /** 释放后的过渡时长，拖动过程中为 0（直接跟手） */
  settle: number;
  easing: string;
  /** 纵向拖动带来的轻微卷曲，-1..1 */
  curlY: number;
  mode: 'drag' | 'settle';
}

interface TurnDrag {
  from: number;
  startX: number;
  startY: number;
  lastX: number;
  width: number;
  height: number;
  startedAt: number;
  dir: TurnDirection;
  velocity: number;
  lastAt: number;
  moved: boolean;
  /** 按下位置带来的角落卷曲倾向：底部为正，顶部为负 */
  originCurl: number;
}

export default function AlbumReader() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast, openViewer } = useApp();
  const detailQuery = useQuery({ queryKey: ['album', id], queryFn: () => api.album(id!), enabled: Boolean(id) });
  const [spread, setSpread] = useState(0);
  // 翻页动画期间盖在最上层的纸页，动画结束后卸载
  const [turn, setTurn] = useState<TurnState | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [preset, setPreset] = useState<'a4' | 'square'>('a4');
  const [includeNotes, setIncludeNotes] = useState(true);
  const [exporting, setExporting] = useState(false);
  const bookRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<TurnDrag | null>(null);
  const bodyPress = useRef<{ x: number; y: number } | null>(null);
  const finishTimer = useRef<number | null>(null);
  const suppressClick = useRef(false);

  const album = detailQuery.data?.album;
  const pages = detailQuery.data?.pages ?? [];
  const maxSpread = maxSpreadOf(pages);
  const current = spreadAt(pages, spread);
  // 翻页过程中底层内容保持起翻摊面，落地后才和翻起的书页同步切换
  const base = turn ? spreadDuringTurn(pages, turn.from, turn.dir) : current;
  const page = current.right ?? current.left ?? pages[0];
  const turnFrom = turn ? spreadAt(pages, turn.from) : null;
  const turnTarget = turn ? spreadAt(pages, turn.dir === 'next' ? turn.from + 1 : turn.from - 1) : null;
  // next：当前右页翻到左边，背面是下一摊的左页；prev 相反
  const turnFront = turn?.dir === 'next' ? turnFrom?.right : turnFrom?.left;
  const turnBack = turn?.dir === 'next' ? turnTarget?.left : turnTarget?.right;

  const clearFinishTimer = () => {
    if (finishTimer.current !== null) {
      window.clearTimeout(finishTimer.current);
      finishTimer.current = null;
    }
  };

  /** 滚轮、键盘与箭头共用的翻页：从 0 平滑转到 180°，与拖动释放后的动效一致。 */
  const animateTurn = useCallback(
    (dir: TurnDirection) => {
      if (turn) return;
      const target = dir === 'next' ? spread + 1 : spread - 1;
      if (target < 0 || target > maxSpread) return;
      clearFinishTimer();
      setTurn({ from: spread, dir, progress: 0, settle: 0, easing: TURN_EASING, curlY: 0.35, mode: 'settle' });
      playPaperTurn(1);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const duration = TURN_DURATION;
          setTurn((prev) => (prev ? { ...prev, progress: 1, settle: duration } : prev));
          finishTimer.current = window.setTimeout(() => {
            // 落地稳定后才切换摊面，切换与落页同一帧完成
            setSpread(target);
            setTurn(null);
          }, duration + 30);
        });
      });
    },
    [maxSpread, spread, turn],
  );

  const go = useCallback(
    (next: number) => {
      if (next < 0 || next > maxSpread || next === spread) return;
      animateTurn(next > spread ? 'next' : 'prev');
    },
    [animateTurn, maxSpread, spread],
  );

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || turn) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    suppressClick.current = false;
    // 命中判定：左右边缘优先翻页，正文区留给划词与选中
    const zone = readerHitZone((event.clientX - rect.left) / rect.width);
    const dir = zoneDirection(zone);
    if (!dir) {
      bodyPress.current = { x: event.clientX, y: event.clientY };
      return;
    }
    const target = dir === 'next' ? spread + 1 : spread - 1;
    if (target < 0 || target > maxSpread) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      from: spread,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      // 一摊是左右两页，拖动阈值按单页宽度计算
      width: rect.width / 2,
      height: rect.height,
      startedAt: performance.now(),
      dir,
      velocity: 0,
      lastAt: performance.now(),
      moved: false,
      // 从右下 / 左下角起手时，纵向卷曲天然偏向底部
      originCurl: ((event.clientY - rect.top) / rect.height - 0.5) * 0.8,
    };
    setTurn({ from: spread, dir, progress: 0, settle: 0, easing: TURN_EASING, curlY: 0, mode: 'drag' });
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) {
      // 正文区拖动不翻页，但抬起后不能再把这次拖动当成单击
      const press = bodyPress.current;
      if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 3) {
        suppressClick.current = true;
      }
      return;
    }
    const now = performance.now();
    const elapsed = Math.max(1, now - drag.lastAt);
    drag.velocity = (event.clientX - drag.lastX) / elapsed;
    drag.lastX = event.clientX;
    drag.lastAt = now;
    if (Math.abs(event.clientX - drag.startX) > 3) {
      drag.moved = true;
      suppressClick.current = true;
    }
    const progress = dragProgress(event.clientX - drag.startX, drag.width, drag.dir, drag.velocity);
    const curlY = Math.max(
      -1,
      Math.min(1, drag.originCurl + dragVerticalCurl(event.clientY - drag.startY, drag.height)),
    );
    setTurn((prev) => (prev ? { ...prev, progress, curlY } : prev));
  };

  const settleDrag = (complete: boolean, drag: TurnDrag) => {
    const elapsed = performance.now() - drag.startedAt;
    const duration = complete ? completeDuration(elapsed) : settleDuration();
    const easing = complete ? TURN_EASING : BOUNCE_EASING;
    setTurn((prev) => (prev ? { ...prev, settle: duration, easing, curlY: 0, mode: 'settle' } : prev));
    requestAnimationFrame(() => {
      setTurn((prev) => (prev ? { ...prev, progress: complete ? 1 : 0 } : prev));
      clearFinishTimer();
      finishTimer.current = window.setTimeout(() => {
        if (complete) setSpread(drag.dir === 'next' ? drag.from + 1 : drag.from - 1);
        setTurn(null);
      }, duration + 30);
    });
    if (complete) playPaperTurn(1);
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) {
      bodyPress.current = null;
      return;
    }
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    // 只是轻点边缘也算单击翻页，不当作未过阈值的回弹
    const complete =
      !drag.moved || shouldCompleteTurn(event.clientX - drag.startX, drag.width, drag.dir, drag.velocity);
    settleDrag(complete, drag);
  };

  const onPointerCancel = () => {
    const drag = dragRef.current;
    if (!drag) {
      bodyPress.current = null;
      return;
    }
    dragRef.current = null;
    settleDrag(false, drag);
  };

  /** 单击：页面右 1/4 向后翻、左 1/4 向前翻，中间正文区不翻页。 */
  const onBookClick = (event: MouseEvent<HTMLDivElement>) => {
    if (turn) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const dir = readerClickZone((event.clientX - rect.left) / rect.width);
    if (!dir) return;
    const target = dir === 'next' ? spread + 1 : spread - 1;
    if (target < 0 || target > maxSpread) return;
    animateTurn(dir);
  };

  useEffect(() => {
    setSpread(0);
    setTurn(null);
  }, [id]);

  useEffect(() => () => clearFinishTimer(), []);

  // 滚轮翻页：与拖动释放后走同一条 180° 动画
  useEffect(() => {
    const book = bookRef.current;
    if (!book) return;
    let lastAt = 0;
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) < 4) return;
      event.preventDefault();
      const now = performance.now();
      if (now - lastAt < 240) return;
      lastAt = now;
      animateTurn(event.deltaY > 0 ? 'next' : 'prev');
    };
    book.addEventListener('wheel', onWheel, { passive: false });
    return () => book.removeEventListener('wheel', onWheel);
  }, [animateTurn]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') go(spread + 1);
      if (event.key === 'ArrowLeft') go(spread - 1);
      if (event.key === 'Escape') {
        if (exportOpen) setExportOpen(false);
        else navigate('/albums');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, navigate, exportOpen, spread]);

  const runExport = async () => {
    if (!id) return;
    setExporting(true);
    try {
      const result = await api.exportAlbum(id, preset, includeNotes);
      const link = document.createElement('a');
      link.href = result.downloadUrl;
      link.download = result.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      await queryClient.invalidateQueries();
      setExportOpen(false);
      toast(`PDF 已生成 · ${result.preset}`);
    } catch (err) {
      toast((err as ApiError).message, 'error');
    } finally {
      setExporting(false);
    }
  };

  if (detailQuery.isLoading) {
    return (
      <div className="page">
        <div className="center-note">
          <span className="spinner" />
        </div>
      </div>
    );
  }

  if (!album || !page) {
    return (
      <div className="page">
        <div className="page-inner page-pad">
          <p className="muted">影集不存在。</p>
          <Link to="/albums" className="btn ghost small" style={{ marginTop: 20 }}>
            回书架
          </Link>
        </div>
      </div>
    );
  }

  const presetStyle = STYLE_PRESETS[album.stylePreset];
  const renderSheet = (target: AlbumPage | null) => (
    <PageSheet album={album} page={target} presetStyle={presetStyle} onOpenPhoto={openViewer} />
  );

  const turnAngles = turn ? curlStripAngles(turn.progress, turn.dir, TURN_STRIP_COUNT) : [];
  const turnTilt = turn ? turn.curlY * pageCurl(turn.progress) : 0;

  /**
   * 把翻起的书页切成若干条带，首条贴着书脊、后续条带逐段接在自由边一侧；
   * 每条带绕书脊侧边缘旋转，靠近拖拽角落的条带转得更多，拼出连续柔曲面。
   */
  const renderTurnStrips = (): ReactNode => {
    if (!turn) return null;
    const stripWidth = `${100 / TURN_STRIP_COUNT}%`;
    const build = (index: number): ReactNode => {
      if (index >= TURN_STRIP_COUNT) return null;
      const t = (index + 0.5) / TURN_STRIP_COUNT;
      const angle = turnAngles[index] ?? 0;
      const shade = Math.min(0.22, (Math.abs(angle) / 180) * 0.45);
      // 条带只显示整页的一条纵向切片，靠负偏移把内容对齐到原位
      const contentLeft =
        turn.dir === 'next' ? -index * 100 : -(TURN_STRIP_COUNT - 1 - index) * 100;
      const placement =
        turn.dir === 'next'
          ? { left: index === 0 ? 0 : '100%', width: stripWidth }
          : { right: index === 0 ? 0 : '100%', width: stripWidth };
      return (
        <div
          key={index}
          className={`reader-turn-strip ${turn.dir}`}
          style={{
            ...placement,
            transform: `rotateY(${angle}deg) rotateX(${curlTiltY(turnTilt, t)}deg)`,
            transition: turn.settle ? `transform ${turn.settle}ms ${turn.easing}` : 'none',
          }}
          onTransitionEnd={
            index === 0
              ? (event) => {
                  if (event.propertyName !== 'transform') return;
                  if (turn.mode !== 'settle' || turn.progress !== 1) return;
                  setSpread(turn.dir === 'next' ? turn.from + 1 : turn.from - 1);
                  setTurn(null);
                }
              : undefined
          }
        >
          <div className="reader-turn-face front">
            <div
              className="reader-turn-page"
              style={{ left: `${contentLeft}%`, width: `${TURN_STRIP_COUNT * 100}%` }}
            >
              {renderSheet(turnFront ?? null)}
            </div>
            <span className="reader-turn-shade" style={{ opacity: shade }} />
          </div>
          <div className="reader-turn-face back">
            <div
              className="reader-turn-page"
              style={{ left: `${contentLeft}%`, width: `${TURN_STRIP_COUNT * 100}%` }}
            >
              {renderSheet(turnBack ?? null)}
            </div>
            <span className="reader-turn-shade" style={{ opacity: shade }} />
          </div>
          {build(index + 1)}
        </div>
      );
    };
    return build(0);
  };

  return (
    <div className={`page reader-shell style-${album.stylePreset} ratio-${normalizePageRatio(album.pageRatio)}`}>
      <div className="reader-bar">
        <div className="reader-bar-left">
          <button className="btn text small" onClick={() => navigate('/albums')}>
            ← 书架
          </button>
          <span className="reader-title">{album.title}</span>
        </div>
        <div className="reader-bar-right">
          <button className="btn text small" onClick={() => setExportOpen(true)}>
            导出 PDF
          </button>
          <Link to={`/albums/${album.id}/edit`} className="btn ghost small">
            编辑
          </Link>
        </div>
      </div>

      <div className="reader-stage">
        <button className="reader-arrow left" onClick={() => go(spread - 1)} disabled={spread === 0} aria-label="上一摊">
          ‹
        </button>

        <div className="reader-page-wrap">
          <div
            className="reader-book"
            ref={bookRef}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerCancel}
            onClick={onBookClick}
            onClickCapture={(event) => {
              if (!suppressClick.current) return;
              event.preventDefault();
              event.stopPropagation();
              suppressClick.current = false;
            }}
          >
            <div
              className={`reader-spread ${base.left === null ? 'is-cover' : ''}`}
              style={
                {
                  aspectRatio: spreadRatioCss(album.pageRatio),
                  // 翻页角度驱动页下浅阴影的抬升，由 CSS 直接参与 box-shadow 计算
                  '--turn-lift': String(turn ? pageCurl(turn.progress) : 0),
                } as CSSProperties
              }
            >
              <div className="reader-half left">
                {base.left && renderSheet(base.left)}
              </div>
              <div className="reader-half right">
                {renderSheet(base.right)}
              </div>
              <span className="reader-spine" aria-hidden="true" />
              {turn && (turnFront || turnBack) ? (
                <div
                  key={`${turn.from}-${turn.dir}`}
                  className={`reader-turn driven ${turn.dir}`}
                  style={{ '--turn-progress': String(turn.progress) } as CSSProperties}
                >
                  <div className="reader-turn-surface">{renderTurnStrips()}</div>
                </div>
              ) : null}
            </div>
          </div>
          <p className="reader-footnote muted small">
            第 {page.pageNumber} 页 / 共 {pages.length} 页 · 左右边缘拖动翻页，滚轮或方向键也可以翻
          </p>
        </div>

        <button
          className="reader-arrow right"
          onClick={() => go(spread + 1)}
          disabled={spread === maxSpread}
          aria-label="下一摊"
        >
          ›
        </button>
      </div>

      {exportOpen && (
        <>
          <div className="scrim" onClick={() => setExportOpen(false)} />
          <div className="modal" role="dialog" aria-label="导出 PDF">
            <h3>导出 PDF</h3>
            <p className="muted small" style={{ marginTop: 8 }}>
              版式与阅读器一致。导出前会把照片压到长边 2000px，保证文件不至于过大。
            </p>
            <div className="field" style={{ marginTop: 18 }}>
              <span>版式</span>
              <div className="chips">
                <button className={`chip ${preset === 'a4' ? 'active' : ''}`} onClick={() => setPreset('a4')}>
                  竖版 A4
                </button>
                <button className={`chip ${preset === 'square' ? 'active' : ''}`} onClick={() => setPreset('square')}>
                  方形 210×210
                </button>
              </div>
            </div>
            <label className="chk" style={{ marginTop: 16 }}>
              <input type="checkbox" checked={includeNotes} onChange={(e) => setIncludeNotes(e.target.checked)} />
              带上照片的随笔正文
            </label>
            {album.lastExportAt && (
              <p className="muted small" style={{ marginTop: 10 }}>
                上次导出：{formatShortDate(album.lastExportAt)}
              </p>
            )}
            <div className="modal-actions">
              <button className="btn ghost small" onClick={() => setExportOpen(false)}>
                取消
              </button>
              <button className="btn small" disabled={exporting} onClick={() => void runExport()}>
                {exporting ? '正在生成…' : '生成并下载'}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
