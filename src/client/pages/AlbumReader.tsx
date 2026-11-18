import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../api.ts';
import { useApp } from '../state.ts';
import { STYLE_PRESETS, normalizePageRatio, pageRatioCss } from '../../shared/albumLayout.ts';
import { normalizeCoverPreset } from '../../shared/coverPresets.ts';
import AlbumCover from '../components/AlbumCover.tsx';
import type { AlbumPage, StylePreset } from '../../shared/albumLayout.ts';
import {
  dragProgress,
  readerHitZone,
  settleDuration,
  shouldCompleteTurn,
  turnAngle,
  zoneDirection,
} from '../../shared/readerGesture.ts';
import type { TurnDirection } from '../../shared/readerGesture.ts';
import { playPaperTurn } from '../lib/paperSound.ts';
import type { Album } from '../../shared/types.ts';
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
  page: AlbumPage;
  presetStyle: StylePreset;
  onOpenPhoto: (photoId: string) => void;
}) {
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
      className="reader-page"
      style={{ background: presetStyle.background, color: presetStyle.ink, aspectRatio: pageRatioCss(album.pageRatio) }}
    >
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
              onClick={() => onOpenPhoto(block.photoId)}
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
              onClick={() => onOpenPhoto(block.photoId)}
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
      <span className="reader-page-number">{page.pageNumber}</span>
    </div>
  );
}

interface TurnState {
  from: number;
  dir: TurnDirection;
  progress: number;
  /** 释放后的过渡时长，拖动过程中为 0（直接跟手） */
  settle: number;
  mode: 'drag' | 'settle';
}

interface TurnDrag {
  from: number;
  startX: number;
  lastX: number;
  width: number;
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
  const [index, setIndex] = useState(0);
  // 翻页动画期间盖在最上层的旧页，动画结束后卸载
  const [turn, setTurn] = useState<TurnState | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [preset, setPreset] = useState<'a4' | 'square'>('a4');
  const [includeNotes, setIncludeNotes] = useState(true);
  const [exporting, setExporting] = useState(false);
  const bookRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<TurnDrag | null>(null);
  const finishTimer = useRef<number | null>(null);
  const suppressClick = useRef(false);

  const album = detailQuery.data?.album;
  const pages = detailQuery.data?.pages ?? [];
  const page = pages[index];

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
      const target = dir === 'next' ? index + 1 : index - 1;
      if (target < 0 || target >= pages.length) return;
      clearFinishTimer();
      setTurn({ from: index, dir, progress: 0, settle: 0, mode: 'settle' });
      setIndex(target);
      playPaperTurn(1);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const duration = settleDuration(0);
          setTurn((prev) => (prev ? { ...prev, progress: 1, settle: duration } : prev));
          finishTimer.current = window.setTimeout(() => setTurn(null), duration + 30);
        });
      });
    },
    [index, pages.length, turn],
  );

  const go = useCallback(
    (next: number) => {
      if (next < 0 || next >= pages.length || next === index) return;
      animateTurn(next > index ? 'next' : 'prev');
    },
    [animateTurn, index, pages.length],
  );

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || turn) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    // 命中判定：边缘 10% 优先翻页，正文区不在这里处理
    const zone = readerHitZone((event.clientX - rect.left) / rect.width);
    const dir = zoneDirection(zone);
    if (!dir) return;
    const target = dir === 'next' ? index + 1 : index - 1;
    if (target < 0 || target >= pages.length) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      from: index,
      startX: event.clientX,
      lastX: event.clientX,
      width: rect.width,
      dir,
      velocity: 0,
      lastAt: performance.now(),
      moved: false,
    };
    suppressClick.current = false;
    setTurn({ from: index, dir, progress: 0, settle: 0, mode: 'drag' });
    setIndex(target);
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const now = performance.now();
    const elapsed = Math.max(1, now - drag.lastAt);
    drag.velocity = (event.clientX - drag.lastX) / elapsed;
    drag.lastX = event.clientX;
    drag.lastAt = now;
    if (Math.abs(event.clientX - drag.startX) > 3) {
      drag.moved = true;
      suppressClick.current = true;
    }
    const progress = dragProgress(event.clientX - drag.startX, drag.width, drag.dir);
    setTurn((prev) => (prev ? { ...prev, progress } : prev));
  };

  const settleDrag = (complete: boolean, drag: TurnDrag) => {
    const duration = settleDuration(drag.velocity);
    setTurn((prev) => (prev ? { ...prev, settle: duration, mode: 'settle' } : prev));
    requestAnimationFrame(() => {
      setTurn((prev) => (prev ? { ...prev, progress: complete ? 1 : 0 } : prev));
      clearFinishTimer();
      finishTimer.current = window.setTimeout(() => {
        setTurn(null);
        if (!complete) setIndex(drag.from);
      }, duration + 30);
    });
    if (complete) playPaperTurn(1);
  };

  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    settleDrag(shouldCompleteTurn(event.clientX - drag.startX, drag.width, drag.dir), drag);
  };

  const onPointerCancel = () => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    settleDrag(false, drag);
  };

  useEffect(() => {
    setIndex(0);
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
      if (event.key === 'ArrowRight') go(index + 1);
      if (event.key === 'ArrowLeft') go(index - 1);
      if (event.key === 'Escape') {
        if (exportOpen) setExportOpen(false);
        else navigate('/albums');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, index, navigate, exportOpen]);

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
        <button className="reader-arrow left" onClick={() => go(index - 1)} disabled={index === 0} aria-label="上一页">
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
            <PageSheet album={album} page={page} presetStyle={presetStyle} onOpenPhoto={openViewer} />
            {turn && pages[turn.from] ? (
              <div
                key={`${turn.from}-${turn.dir}-${turn.mode}`}
                className={`reader-turn driven ${turn.dir}`}
                style={
                  {
                    transform: `rotateY(${turnAngle(turn.progress, turn.dir)}deg)`,
                    transition: turn.settle
                      ? `transform ${turn.settle}ms cubic-bezier(0.22, 0.61, 0.36, 1)`
                      : 'none',
                    '--turn-progress': String(turn.progress),
                  } as React.CSSProperties
                }
                onTransitionEnd={(event) => {
                  if (event.target === event.currentTarget && turn.mode === 'settle' && turn.progress === 1) {
                    setTurn(null);
                  }
                }}
              >
                <PageSheet
                  album={album}
                  page={pages[turn.from]}
                  presetStyle={presetStyle}
                  onOpenPhoto={openViewer}
                />
              </div>
            ) : null}
          </div>
          <p className="reader-footnote muted small">
            第 {page.pageNumber} 页 / 共 {pages.length} 页 · 左右边缘拖动翻页，滚轮或方向键也可以翻
          </p>
        </div>

        <button
          className="reader-arrow right"
          onClick={() => go(index + 1)}
          disabled={index === pages.length - 1}
          aria-label="下一页"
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
