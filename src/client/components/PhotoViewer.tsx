import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, originalUrl, thumbUrl } from '../api.ts';
import type { PhotoRef } from '../../shared/types.ts';
import { formatDateCN, formatTime } from '../lib/format.ts';
import { useApp } from '../state.ts';

export function PhotoViewer({ photoId, onClose }: { photoId: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { toast } = useApp();
  const photoQuery = useQuery({ queryKey: ['photo', photoId], queryFn: () => api.photo(photoId) });
  const notesQuery = useQuery({ queryKey: ['photo-notes', photoId], queryFn: () => api.photoNotes(photoId) });
  const [text, setText] = useState('');
  const [reminder, setReminder] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState<{ refs: PhotoRef[] } | null>(null);
  const [busy, setBusy] = useState(false);

  const photo = photoQuery.data;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const saveNote = async () => {
    if (!text.trim()) return;
    setSaving(true);
    try {
      await api.createNote({
        text,
        photoIds: [photoId],
        sourceModule: 'home',
        calendarReminder: reminder ? { enabled: true } : undefined,
      });
      setText('');
      setReminder(false);
      await queryClient.invalidateQueries();
      toast('随笔已写下');
    } catch (err) {
      toast((err as ApiError).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const requestDelete = async () => {
    try {
      const result = await api.photoRefs(photoId);
      if (result.count > 0) {
        setConfirming({ refs: result.refs });
        return;
      }
      setConfirming({ refs: [] });
    } catch (err) {
      toast((err as ApiError).message, 'error');
    }
  };

  const doDelete = async () => {
    setBusy(true);
    try {
      const result = await api.deletePhoto(photoId, true);
      await queryClient.invalidateQueries();
      toast(result.removed > 0 ? `照片已删除，${result.removed} 处引用已清理` : '照片已删除');
      setConfirming(null);
      onClose();
    } catch (err) {
      toast((err as ApiError).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  if (photoQuery.isLoading) {
    return (
      <div className="viewer">
        <div className="viewer-media">
          <span className="spinner" />
        </div>
      </div>
    );
  }

  if (!photo) {
    return (
      <div className="viewer">
        <div className="viewer-media">
          <p style={{ color: '#f2efe9' }}>照片不存在或已被删除</p>
        </div>
        <button className="icon-btn viewer-close" onClick={onClose}>
          ×
        </button>
      </div>
    );
  }

  return (
    <div className="viewer">
      <div className="viewer-media">
        <button className="icon-btn viewer-close" onClick={onClose} aria-label="关闭">
          ×
        </button>
        <img
          src={photo.width > 2200 ? thumbUrl(photo, '1600') : originalUrl(photo)}
          alt={photo.originalName}
          style={{ background: photo.accentColor }}
        />
      </div>
      <aside className="viewer-side">
        <div className="side-head">
          <h2 style={{ fontSize: 'calc(18px * var(--app-text-scale, 1))' }}>{formatDateCN(photo.takenAt)}</h2>
          <div className="meta-list">
            <span>{formatTime(photo.takenAt)}</span>
            <span>
              {photo.width} × {photo.height}
            </span>
            <span>{photo.originalName}</span>
            {photo.takenAtSource === 'fileTime' && <span>时间来自文件</span>}
          </div>
        </div>
        <div className="side-body">
          <p className="eyebrow" style={{ marginBottom: 10 }}>
            这张照片的随笔
          </p>
          {notesQuery.data && notesQuery.data.length > 0 ? (
            notesQuery.data.map((note) => (
              <div className="note-item" key={note.id}>
                <p>{note.text}</p>
                <div className="note-meta">
                  <span>{formatDateCN(note.updatedAt)}</span>
                  {note.calendarReminder?.enabled && <span>已记入日历</span>}
                </div>
              </div>
            ))
          ) : (
            <p className="muted small" style={{ marginBottom: 16 }}>
              还没有为这张照片写过什么。
            </p>
          )}

          <div className="viewer-note-form">
            <textarea
              className="textarea"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="为这张照片写点什么…"
            />
            <div className="viewer-note-actions">
              <label className="chk">
                <input type="checkbox" checked={reminder} onChange={(e) => setReminder(e.target.checked)} />
                记入日历
              </label>
              <button className="btn small" disabled={!text.trim() || saving} onClick={() => void saveNote()}>
                {saving ? '保存中…' : '写下'}
              </button>
            </div>
          </div>

          <div className="viewer-danger">
            <button className="btn text small" onClick={() => void requestDelete()}>
              删除这张照片
            </button>
          </div>
        </div>
      </aside>

      {confirming && (
        <>
          <div className="scrim" style={{ zIndex: 110 }} onClick={() => setConfirming(null)} />
          <div className="modal" style={{ zIndex: 120 }}>
            <h3>{confirming.refs.length > 0 ? '这张照片仍被引用' : '删除这张照片？'}</h3>
            {confirming.refs.length > 0 ? (
              <>
                <p className="muted" style={{ marginTop: 10 }}>
                  共 {confirming.refs.length} 处引用，删除后这些位置会一并清理，不会留下破图。
                </p>
                <ul className="ref-list">
                  {confirming.refs.map((ref) => (
                    <li key={`${ref.module}-${ref.entityId}`}>{ref.label}</li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="muted" style={{ marginTop: 10 }}>
                原图与缩略图会被移入回收区，30 天后自动清理。
              </p>
            )}
            <div className="modal-actions">
              <button className="btn ghost small" onClick={() => setConfirming(null)}>
                取消
              </button>
              <button className="btn danger small" disabled={busy} onClick={() => void doDelete()}>
                {busy ? '处理中…' : '确认删除'}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
