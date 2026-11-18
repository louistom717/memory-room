import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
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
  completeDuration,
  dragProgress,
  dragVerticalCurl,
  pageCurl,
  readerHitZone,
  settleDuration,
  shouldCompleteTurn,
  turnAngle,
  zoneDirection,
} from '../../shared/readerGesture.ts';
import type { TurnDirection } from '../../shared/readerGesture.ts';
import { playPaperTurn } from '../lib/paperSound.ts';
import type { Album } from '../../shared/types.ts';
import { maxSpreadOf, spreadAt } from '../../shared/albumSpread.ts';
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
    <div className="reader-page" style={{ background: presetStyle.background, color: presetStyle.ink }}>
      {page.kind === 'cover' && normalizeCoverPreset(album.coverPreset) !== 'classic' ? (
        <AlbumCover
          preset={normalizeCoverPreset(album.coverPreset)}
          title={album.title}
          photoId={album.coverPhotoId ?? album.photoIds[0]}
          photoCount={album.photoIds.length}
        />
      ) : page.kind === 'cover' ? (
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
          <h1
            className="reader-cover-title"
            style={{
              fontFamily: album.typography.titleFont === 'serif' ? 'var(--serif)' : 'var(--sans)',
              bottom: `${(1 - page.captionY) * 100}%`,
              display: page.textBlocks?.length ? 'none' : undefined,
            }}
          >
            {album.title}
          </h1>
          {!page.textBlocks?.length && (
            <span className="reader-cover-meta">
              {formatShortDate(album.updatedAt)} · {album.photoIds.length} 张
            </span>
          )}
          {textLayers}
        </>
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
      setTurn({ from: spread, dir, progress: 0, settle: 0, easing: TURN_EASING, curlY: 0, mode: 'settle' });
      setSpread(target);
      playPaperTurn(1);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const duration = TURN_DURATION;
          setTurn((prev) => (prev ? { ...prev, progress: 1, settle: duration } : prev));
          finishTimer.current = window.setTimeout(() => setTurn(null), duration + 30);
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
    };
    setTurn({ from: spread, dir, progress: 0, settle: 0, easing: TURN_EASING, curlY: 0, mode: 'drag' });
    setSpread(target);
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
    const curlY = dragVerticalCurl(event.clientY - drag.startY, drag.height);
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
        setTurn(null);
        if (!complete) setSpread(drag.from);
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
    const complete = !drag.moved || shouldCompleteTurn(event.clientX - drag.startX, drag.width, drag.dir);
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
            onClickCapture={(event) => {
              if (!suppressClick.current) return;
              event.preventDefault();
              event.stopPropagation();
              suppressClick.current = false;
            }}
          >
            <div
              className={`reader-spread ${spread === 0 ? 'is-cover' : ''}`}
              style={{ aspectRatio: spreadRatioCss(album.pageRatio) }}
            >
              <div className="reader-half left" onClick={() => go(spread - 1)}>
                {current.left ? renderSheet(current.left) : <div className="reader-endpaper" />}
              </div>
              <div className="reader-half right" onClick={() => go(spread + 1)}>
                {renderSheet(current.right)}
              </div>
              <span className="reader-spine" aria-hidden="true" />
              {turn && (turnFront || turnBack) ? (
                <div
                  key={`${turn.from}-${turn.dir}-${turn.mode}`}
                  className={`reader-turn driven ${turn.dir}`}
                  data-settling={turn.settle > 0 || undefined}
                  style={
                    {
                      transform: `rotateY(${turnAngle(turn.progress, turn.dir)}deg)`,
                      transition: turn.settle
                        ? `transform ${turn.settle}ms ${turn.easing}`
                        : 'none',
                      '--turn-progress': String(turn.progress),
                      '--turn-curl': String(pageCurl(turn.progress)),
                      '--turn-curl-y': String(turn.curlY),
                      '--turn-settle-duration': turn.settle ? `${turn.settle}ms` : undefined,
                    } as CSSProperties
                  }
                  onTransitionEnd={(event) => {
                    if (event.target === event.currentTarget && turn.mode === 'settle' && turn.progress === 1) {
                      setTurn(null);
                    }
                  }}
                >
                  <div className="reader-turn-face front">{renderSheet(turnFront ?? null)}</div>
                  <div className="reader-turn-face back">{renderSheet(turnBack ?? null)}</div>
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
