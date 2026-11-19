import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../api.ts';
import { useApp } from '../state.ts';
import { normalizePageRatio, pageRatioCss, textFontSize } from '../../shared/albumLayout.ts';
import { COVER_BACKGROUND, normalizeCoverPreset } from '../../shared/coverPresets.ts';
import { resolveAlbumPaper } from '../../shared/albumModel.ts';
import AlbumCover from '../components/AlbumCover.tsx';
import type { AlbumPage } from '../../shared/albumLayout.ts';
import type { Album } from '../../shared/types.ts';
import { formatShortDate } from '../lib/format.ts';
import '../styles/albums.css';

/** 一页的全部内容：封面按版式渲染，内页按模板与自由排版渲染。 */
function PageSheet({
  album,
  page,
  onOpenPhoto,
}: {
  album: Album;
  page: AlbumPage | null;
  onOpenPhoto: (photoId: string) => void;
}) {
  if (!page) {
    return <div className="reader-sheet reader-sheet-blank" />;
  }

  const paper = resolveAlbumPaper(album);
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
        // 与编辑器同一套字号换算，未显式设置时也用版式默认值。
        fontSize: `${textFontSize(block)}cqw`,
        color: block.color ?? paper.ink,
      }}
    >
      {block.text}
    </div>
  ));

  return (
    <div
      className={`reader-sheet ${page.kind === 'cover' ? 'reader-sheet-cover' : ''}`.trim()}
      style={{
        // 内页默认跟随封面预设的纸张；封面用预设底色承接版式留白。
        background:
          page.kind === 'cover'
            ? COVER_BACKGROUND[normalizeCoverPreset(album.coverPreset)]
            : paper.background,
        color: paper.ink,
      }}
    >
      {page.kind === 'cover' ? (
        <AlbumCover
          preset={normalizeCoverPreset(album.coverPreset)}
          title={album.title}
          photoId={album.coverPhotoId ?? album.photoIds[0]}
          photoCount={album.photoIds.length}
          textBlocks={page.textBlocks}
          photoSize="original"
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
              {/* 阅读页直接用原图：不裁切、不改比例、不经过缩略图重编码 */}
              <img src={`/media/original/${block.photoId}`} alt="" />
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

export default function AlbumReader() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast, openViewer } = useApp();
  const detailQuery = useQuery({ queryKey: ['album', id], queryFn: () => api.album(id!), enabled: Boolean(id) });
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState<'next' | 'prev'>('next');
  const [exportOpen, setExportOpen] = useState(false);
  const [preset, setPreset] = useState<'a4' | 'square'>('a4');
  const [includeNotes, setIncludeNotes] = useState(true);
  const [exporting, setExporting] = useState(false);

  const album = detailQuery.data?.album;
  const pages = detailQuery.data?.pages ?? [];
  const page = pages[Math.min(index, pages.length - 1)];

  const go = useCallback(
    (next: number) => {
      if (next < 0 || next >= pages.length || next === index) return;
      setDirection(next > index ? 'next' : 'prev');
      setIndex(next);
    },
    [index, pages.length],
  );

  useEffect(() => {
    setIndex(0);
    setDirection('next');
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
  }, [go, navigate, exportOpen, index]);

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
            key={index}
            className={`reader-page ${direction}`}
            style={{ aspectRatio: pageRatioCss(album.pageRatio) }}
          >
            <PageSheet album={album} page={page} onOpenPhoto={openViewer} />
          </div>
          <p className="reader-footnote muted small">
            第 {page.pageNumber} 页 / 共 {pages.length} 页 · 方向键或左右按钮翻页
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
              版式与阅读器一致，照片直接使用原图，不裁切、不改比例、不缩放。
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
