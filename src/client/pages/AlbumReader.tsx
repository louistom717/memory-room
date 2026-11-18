import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../api.ts';
import { useApp } from '../state.ts';
import { STYLE_PRESETS } from '../../shared/albumLayout.ts';
import type { AlbumPage, StylePreset } from '../../shared/albumLayout.ts';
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
        fontFamily: album.typography.titleFont === 'serif' ? 'var(--serif)' : 'var(--sans)',
        color: block.color ?? presetStyle.ink,
      }}
    >
      {block.text}
    </div>
  ));

  return (
    <div className="reader-page" style={{ background: presetStyle.background, color: presetStyle.ink }}>
      {page.kind === 'cover' ? (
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

export default function AlbumReader() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast, openViewer } = useApp();
  const detailQuery = useQuery({ queryKey: ['album', id], queryFn: () => api.album(id!), enabled: Boolean(id) });
  const [index, setIndex] = useState(0);
  // 翻页动画期间盖在最上层的旧页，动画结束后卸载
  const [turn, setTurn] = useState<{ from: number; dir: 'next' | 'prev' } | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [preset, setPreset] = useState<'a4' | 'square'>('a4');
  const [includeNotes, setIncludeNotes] = useState(true);
  const [exporting, setExporting] = useState(false);

  const album = detailQuery.data?.album;
  const pages = detailQuery.data?.pages ?? [];
  const page = pages[index];

  const go = useCallback(
    (next: number) => {
      if (next < 0 || next >= pages.length) return;
      setTurn({ from: index, dir: next > index ? 'next' : 'prev' });
      setIndex(next);
    },
    [index, pages.length],
  );

  useEffect(() => {
    setIndex(0);
  }, [id]);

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
    <div className={`page reader-shell style-${album.stylePreset}`}>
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
          <div className="reader-book">
            <PageSheet album={album} page={page} presetStyle={presetStyle} onOpenPhoto={openViewer} />
            {turn && pages[turn.from] ? (
              <div
                key={`${turn.from}-${turn.dir}`}
                className={`reader-turn ${turn.dir}`}
                onAnimationEnd={() => setTurn(null)}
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
            第 {page.pageNumber} 页 / 共 {pages.length} 页 · 左右方向键翻页，点照片可写随笔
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
