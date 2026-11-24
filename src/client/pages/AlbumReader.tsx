import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../api.ts';
import { useApp } from '../state.ts';
import { normalizePageRatio, pageRatioCss, textFlow, textFlowStyle, textFontSize } from '../../shared/albumLayout.ts';
import { normalizeCoverPreset } from '../../shared/coverPresets.ts';
import { fontStack } from '../../shared/fonts.ts';
import { resolveAlbumPaper, resolveCoverRegionColors, resolveCoverTone } from '../../shared/albumModel.ts';
import { wallGradientCss } from '../../shared/wall.ts';
import AlbumCover from '../components/AlbumCover.tsx';
import RichText from '../components/RichText.tsx';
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
  const flow = textFlowStyle(textFlow(album.typography));
  const textLayers = (page.textBlocks ?? []).map((block) => {
    const gradient = wallGradientCss(block.colorGradient);
    return (
      <div
        key={block.id}
        className={`reader-text ${block.role}`}
        style={{
          left: `${block.x * 100}%`,
          top: `${block.y * 100}%`,
          width: `${block.w * 100}%`,
          height: `${block.h * 100}%`,
          fontFamily: fontStack(block.fontFamily ?? album.typography.titleFont),
          fontWeight: block.bold ? 700 : 400,
          // 与编辑器同一套字号换算，未显式设置时也用版式默认值。
          fontSize: `${textFontSize(block)}cqw`,
          color: gradient ? 'transparent' : block.color ?? paper.ink,
          ...(gradient
            ? {
                backgroundImage: gradient,
                WebkitBackgroundClip: 'text',
                backgroundClip: 'text',
              }
            : {}),
          ...flow,
        }}
      >
        {block.text ? <RichText text={block.text} fontRuns={block.fontRuns} /> : null}
      </div>
    );
  });

  return (
    <div
      className={`reader-sheet ${page.kind === 'cover' ? 'reader-sheet-cover' : ''}`.trim()}
      style={{
        // 内页默认跟随封面预设的纸张；封面用预设底色承接版式留白。
        background:
          page.kind === 'cover' ? resolveCoverTone(album) : paper.background,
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
          themeColors={resolveCoverRegionColors(album)}
          typography={album.typography}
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
                fontFamily: fontStack(album.typography.titleFont),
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
  const [exportResult, setExportResult] = useState<{
    downloadUrl: string;
    fileName: string;
    preset: string;
  } | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const exportLock = useRef(false);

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
        if (exportError) setExportError(null);
        else if (exportResult) setExportResult(null);
        else if (exportOpen) setExportOpen(false);
        else navigate('/albums');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, navigate, exportOpen, exportResult, exportError, index]);

  const runExport = async () => {
    // 同步锁防止连点：状态更新是异步的，仅靠 exporting 可能重复触发导出。
    if (!id || exportLock.current) return;
    exportLock.current = true;
    // 立即收起配置弹窗，导出在后台进行，阅读界面不被遮挡。
    setExportOpen(false);
    setExportResult(null);
    setExportError(null);
    setExporting(true);
    try {
      const result = await api.exportAlbum(id, preset, includeNotes);
      await queryClient.invalidateQueries();
      // 完成后单独弹提示，由用户在提示里点击下载，避免异步自动下载被浏览器拦截。
      setExportResult({ downloadUrl: result.downloadUrl, fileName: result.fileName, preset: result.preset });
    } catch (err) {
      setExportError((err as ApiError).message);
    } finally {
      exportLock.current = false;
      setExporting(false);
    }
  };

  const downloadExport = () => {
    if (!exportResult) return;
    const link = document.createElement('a');
    link.href = exportResult.downloadUrl;
    link.download = exportResult.fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    toast(`PDF 已下载 · ${exportResult.preset}`);
    setExportResult(null);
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
          {exporting && <span className="muted small">后台生成 PDF…</span>}
          <button className="btn text small" disabled={exporting} onClick={() => setExportOpen(true)}>
            {exporting ? '正在生成…' : '导出 PDF'}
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
                生成并下载
              </button>
            </div>
          </div>
        </>
      )}

      {exportResult && (
        <>
          <div className="scrim" onClick={() => setExportResult(null)} />
          <div className="modal" role="dialog" aria-label="PDF 已生成">
            <h3>PDF 已生成</h3>
            <p className="muted small" style={{ marginTop: 8 }}>
              {exportResult.fileName} 已准备好，点击下载保存到本机。
            </p>
            <div className="modal-actions">
              <button className="btn ghost small" onClick={() => setExportResult(null)}>
                关闭
              </button>
              <button className="btn small" onClick={downloadExport}>
                下载 PDF
              </button>
            </div>
          </div>
        </>
      )}

      {exportError && (
        <>
          <div className="scrim" onClick={() => setExportError(null)} />
          <div className="modal" role="dialog" aria-label="导出失败">
            <h3>导出失败</h3>
            <p className="muted small" style={{ marginTop: 8 }}>
              {exportError}
            </p>
            <div className="modal-actions">
              <button className="btn ghost small" onClick={() => setExportError(null)}>
                关闭
              </button>
              <button className="btn small" onClick={() => void runExport()}>
                重试
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
