import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, ApiError, thumbUrl } from '../api.ts';
import { applyClick, clearSelection, selectAll } from '../../shared/selection.ts';
import type { DrawerOptions } from '../state.ts';
import type { ImportJobView, Photo } from '../../shared/types.ts';
import { formatShortDate } from '../lib/format.ts';
import { FootprintImportDialog } from './FootprintImportDialog.tsx';

interface Props {
  options: DrawerOptions;
  onClose: () => void;
  onOpenViewer: (photoId: string) => void;
}

export function PhotoDrawer({ options, onClose, onOpenViewer }: Props) {
  const queryClient = useQueryClient();
  const selectMode = options.mode === 'select';
  const [tab, setTab] = useState<'photos' | 'notes'>(options.initialTab ?? 'photos');
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selection, setSelection] = useState<string[]>(options.selected ?? []);
  const [anchorId, setAnchorId] = useState<string | null>((options.selected ?? [])[0] ?? null);
  const [job, setJob] = useState<ImportJobView | null>(null);
  const [suggestJob, setSuggestJob] = useState<ImportJobView | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [noteText, setNoteText] = useState('');
  const [noteReminder, setNoteReminder] = useState(false);
  const [savingNote, setSavingNote] = useState(false);

  const load = useCallback(
    async (offset: number) => {
      try {
        const page = await api.photos(offset, 120);
        setPhotos((prev) => (offset === 0 ? page.items : [...prev, ...page.items]));
        setTotal(page.total);
        setHasMore(page.hasMore);
      } catch (err) {
        setMessage((err as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void load(0);
  }, [load]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (suggestJob) {
        setSuggestJob(null);
        return;
      }
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, suggestJob]);

  const toggle = (photo: Photo, shiftKey = false) => {
    if (!selectMode) return;
    const result = applyClick(selection, photos.map((item) => item.id), photo.id, {
      shift: shiftKey,
      anchor: anchorId,
      multiple: options.multiple !== false,
    });
    setSelection(result.selected);
    setAnchorId(result.anchor);
  };

  const confirm = () => {
    const chosen = photos.filter((p) => selection.includes(p.id));
    options.onConfirm?.(chosen);
    onClose();
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setMessage(null);
    setJob({ id: 'pending', kind: 'import', status: 'running', total: files.length, done: 0, imported: 0, duplicates: 0, failures: [] });
    try {
      const result = await api.importPhotos(Array.from(files));
      setJob(result);
      // 一批导入只弹一次：识别到城市就列出来等确认，没有位置信息也会弹窗说明原因
      setSuggestJob(result);
      const parts = [`导入 ${result.imported} 张`];
      if (result.duplicates) parts.push(`重复 ${result.duplicates} 张`);
      if (result.failures.length) parts.push(`失败 ${result.failures.length} 张`);
      setMessage(parts.join('，'));
      await queryClient.invalidateQueries();
      await load(0);
    } catch (err) {
      setMessage((err as ApiError).message);
      setJob(null);
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const saveNote = async () => {
    if (!noteText.trim()) return;
    setSavingNote(true);
    try {
      await api.createNote({
        text: noteText,
        sourceModule: options.sourceModule ?? 'drawer',
        photoIds: selection,
        calendarReminder: noteReminder ? { enabled: true } : undefined,
      });
      setNoteText('');
      setNoteReminder(false);
      await queryClient.invalidateQueries();
      setMessage('随笔已写下');
    } catch (err) {
      setMessage((err as ApiError).message);
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label={options.title ?? '照片库'}>
        <header className="drawer-head">
          <h2>{options.title ?? (selectMode ? '选择照片' : '照片库')}</h2>
          <button className="icon-btn plain" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </header>

        <div className="tabs">
          <button className={`tab ${tab === 'photos' ? 'active' : ''}`} onClick={() => setTab('photos')}>
            照片 {total > 0 ? `· ${total}` : ''}
          </button>
          <button className={`tab ${tab === 'notes' ? 'active' : ''}`} onClick={() => setTab('notes')}>
            写随笔
          </button>
        </div>

        <div className="drawer-body">
          {tab === 'photos' ? (
            <>
              <div className="drawer-toolbar">
                <button className="btn ghost small" onClick={() => fileRef.current?.click()}>
                  导入新照片
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*,.heic,.heif"
                  multiple
                  hidden
                  onChange={(e) => void handleFiles(e.target.files)}
                />
                {selectMode && photos.length > 0 && (
                  <div className="drawer-select-tools">
                    <button
                      className="btn ghost small"
                      onClick={() => setSelection(selectAll(photos.map((item) => item.id), selection))}
                    >
                      全选
                    </button>
                    <button
                      className="btn ghost small"
                      disabled={selection.length === 0}
                      onClick={() => {
                        setSelection(clearSelection());
                        setAnchorId(null);
                      }}
                    >
                      清空
                    </button>
                  </div>
                )}
                <span className="drawer-count">
                  {selectMode && selection.length > 0 ? `已选 ${selection.length} 张` : '按拍摄时间倒序'}
                </span>
              </div>
              {selectMode && photos.length > 0 && (
                <p className="muted small drawer-select-hint">点「全选」一次选中全部；按住 Shift 点两张照片，可连选中间所有。</p>
              )}

              {job && (
                <div className="import-progress">
                  <div className="progress-track">
                    <i style={{ width: `${job.total ? Math.round((job.done / job.total) * 100) : 0}%` }} />
                  </div>
                  <p>
                    {job.status === 'running' ? '正在处理照片…' : '处理完成'}
                    <span>
                      {' '}
                      {job.done}/{job.total}
                      {job.failures.length ? ` · ${job.failures.length} 张未导入` : ''}
                    </span>
                  </p>
                  {job.failures.length > 0 && (
                    <ul className="import-failures">
                      {job.failures.slice(0, 6).map((f) => (
                        <li key={f.name}>
                          {f.name} · {f.reason}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              {message && <p className="drawer-message">{message}</p>}

              {loading ? (
                <div className="center-note">
                  <span className="spinner" />
                </div>
              ) : photos.length === 0 ? (
                <div className="drawer-empty">
                  <p>照片库还是空的。</p>
                  <p className="muted">导入的照片只存一份，影集、展厅、随心贴和足迹都从这里引用。</p>
                </div>
              ) : (
                <>
                  <div className="photo-grid">
                    {photos.map((photo) => {
                      const selected = selection.includes(photo.id);
                      return (
                        <button
                          key={photo.id}
                          className={`photo-cell ${selected ? 'selected' : ''}`}
                          onClick={(event) => (selectMode ? toggle(photo, event.shiftKey) : onOpenViewer(photo.id))}
                          title={`${photo.originalName} · ${formatShortDate(photo.takenAt)}`}
                        >
                          <img
                            src={thumbUrl(photo, '240')}
                            alt={photo.originalName}
                            loading="lazy"
                            style={{ background: photo.accentColor }}
                          />
                          {selectMode && <span className="badge">{selected ? '✓' : ''}</span>}
                        </button>
                      );
                    })}
                  </div>
                  {hasMore && (
                    <div style={{ textAlign: 'center', marginTop: 18 }}>
                      <button className="btn text" onClick={() => void load(photos.length)}>
                        加载更多
                      </button>
                    </div>
                  )}
                </>
              )}
            </>
          ) : (
            <div className="note-compose">
              <p className="eyebrow">碎碎念</p>
              <textarea
                className="textarea"
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="写下此刻想到的一句话…"
                autoFocus
              />
              <label className="chk">
                <input type="checkbox" checked={noteReminder} onChange={(e) => setNoteReminder(e.target.checked)} />
                记入日历（每年这一天提醒）
              </label>
              {selection.length > 0 && (
                <p className="muted small">关联 {selection.length} 张照片</p>
              )}
              <div className="note-compose-foot">
                <button className="btn" disabled={!noteText.trim() || savingNote} onClick={() => void saveNote()}>
                  {savingNote ? '保存中…' : '收进抽屉'}
                </button>
                <span className="muted small">{noteText.length} 字</span>
              </div>
              {message && <p className="drawer-message">{message}</p>}
            </div>
          )}
        </div>

        {selectMode && (
          <footer className="drawer-foot">
            <span className="muted small">已选 {selection.length} 张</span>
            <div style={{ display: 'flex', gap: 10 }}>
              <button className="btn ghost small" onClick={onClose}>
                取消
              </button>
              <button className="btn small" disabled={selection.length === 0} onClick={confirm}>
                确认选择
              </button>
            </div>
          </footer>
        )}
      </aside>
      {suggestJob && <FootprintImportDialog job={suggestJob} onClose={() => setSuggestJob(null)} />}
    </>
  );
}
