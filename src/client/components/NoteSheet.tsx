import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, thumbUrl } from '../api.ts';
import { formatDateCN } from '../lib/format.ts';
import { useApp } from '../state.ts';

export function NoteSheet({ noteId, onClose }: { noteId: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { toast, openViewer } = useApp();
  const noteQuery = useQuery({ queryKey: ['note', noteId], queryFn: () => api.note(noteId) });
  const photosQuery = useQuery({ queryKey: ['photos', 'all-for-note'], queryFn: () => api.photos(0, 500) });
  const [text, setText] = useState('');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  const note = noteQuery.data;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const photos = (photosQuery.data?.items ?? []).filter((p) => note?.photoIds.includes(p.id));

  const toggleReminder = async () => {
    if (!note) return;
    try {
      await api.updateNote(note.id, {
        calendarReminder: note.calendarReminder?.enabled ? null : { enabled: true },
      });
      await queryClient.invalidateQueries();
    } catch (err) {
      toast((err as ApiError).message, 'error');
    }
  };

  const save = async () => {
    if (!note || !text.trim()) return;
    setSaving(true);
    try {
      await api.updateNote(note.id, { text });
      await queryClient.invalidateQueries();
      setEditing(false);
      toast('随笔已更新');
    } catch (err) {
      toast((err as ApiError).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!note) return;
    if (!window.confirm('删除这条随笔？照片不受影响。')) return;
    try {
      await api.deleteNote(note.id);
      await queryClient.invalidateQueries();
      toast('随笔已删除');
      onClose();
    } catch (err) {
      toast((err as ApiError).message, 'error');
    }
  };

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="note-sheet" role="dialog" aria-label="随笔">
        <button className="icon-btn plain note-sheet-close" onClick={onClose} aria-label="关闭">
          ×
        </button>
        {!note ? (
          <div className="center-note">
            <span className="spinner" />
          </div>
        ) : (
          <>
            <p className="eyebrow">{formatDateCN(note.createdAt)}</p>
            {editing ? (
              <>
                <textarea className="textarea" value={text} onChange={(e) => setText(e.target.value)} autoFocus />
                <div className="note-sheet-actions">
                  <button className="btn ghost small" onClick={() => setEditing(false)}>
                    取消
                  </button>
                  <button className="btn small" disabled={saving || !text.trim()} onClick={() => void save()}>
                    保存
                  </button>
                </div>
              </>
            ) : (
              <p className="note-sheet-text">{note.text}</p>
            )}

            {photos.length > 0 && (
              <div className="note-sheet-photos">
                {photos.map((photo) => (
                  <button key={photo.id} onClick={() => openViewer(photo.id)}>
                    <img src={thumbUrl(photo, '240')} alt={photo.originalName} />
                  </button>
                ))}
              </div>
            )}

            <div className="note-sheet-foot">
              <label className="chk">
                <input
                  type="checkbox"
                  checked={Boolean(note.calendarReminder?.enabled)}
                  onChange={() => void toggleReminder()}
                />
                记入日历（每年提醒）
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                {!editing && (
                  <button
                    className="btn text small"
                    onClick={() => {
                      setText(note.text);
                      setEditing(true);
                    }}
                  >
                    编辑
                  </button>
                )}
                <button className="btn text small" onClick={() => void remove()}>
                  删除
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}
