import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api.ts';
import { useApp } from '../state.ts';
import type { Sticker } from '../../shared/types.ts';
import { StickerStudio } from './StickerStudio.tsx';

export interface StickerShelfProps {
  open: boolean;
  onClose: () => void;
  /** 把贴纸贴上墙 */
  onPick?: (sticker: Sticker) => void;
}

/** 贴纸库：查看、改名、删除，以及从图片导入新贴纸。 */
export function StickerShelf({ open, onClose, onPick }: StickerShelfProps) {
  const { toast } = useApp();
  const queryClient = useQueryClient();
  const [studioFile, setStudioFile] = useState<File | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['stickers'],
    queryFn: api.stickers,
    enabled: open,
  });
  const stickers = data?.items ?? [];

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['stickers'] });

  const pickFile = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast('只能导入图片文件', 'error');
      return;
    }
    setStudioFile(file);
  };

  const commitRename = async (sticker: Sticker) => {
    const name = draftName.trim();
    setRenamingId(null);
    if (!name || name === sticker.name) return;
    try {
      await api.renameSticker(sticker.id, name);
      await refresh();
    } catch (err) {
      toast(`改名失败：${(err as Error).message}`, 'error');
    }
  };

  const remove = async (sticker: Sticker) => {
    if (!window.confirm(`删除贴纸「${sticker.name}」？墙面上用到它的位置会一起清掉。`)) return;
    try {
      await api.deleteSticker(sticker.id);
      await refresh();
      void queryClient.invalidateQueries({ queryKey: ['wall'] });
      toast(`已删除贴纸「${sticker.name}」`);
    } catch (err) {
      toast(`删除失败：${(err as Error).message}`, 'error');
    }
  };

  if (!open) return null;

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="sticker-shelf" role="dialog" aria-label="贴纸库">
        <header className="sticker-shelf-head">
          <h3>贴纸库</h3>
          <button className="sticker-shelf-close" aria-label="关闭" onClick={onClose}>
            ×
          </button>
        </header>

        <div className="sticker-shelf-actions">
          <button className="btn primary" onClick={() => fileInputRef.current?.click()}>
            ＋ 导入图片做贴纸
          </button>
          <input
            ref={fileInputRef}
            className="sticker-shelf-file"
            type="file"
            accept="image/*"
            onChange={(event) => {
              pickFile(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
        </div>

        {isLoading ? <p className="sticker-shelf-empty muted">读取中…</p> : null}
        {!isLoading && stickers.length === 0 ? (
          <p className="sticker-shelf-empty">
            还没有贴纸。导入一张图片，本机会自动识别主体、抠成透明背景。
          </p>
        ) : null}

        <ul className="sticker-shelf-grid">
          {stickers.map((sticker) => (
            <li className="sticker-card" key={sticker.id}>
              <div className="sticker-card-image">
                <img src={api.stickerUrl(sticker.id)} alt={sticker.name} draggable={false} />
              </div>
              {renamingId === sticker.id ? (
                <input
                  className="sticker-card-rename"
                  autoFocus
                  value={draftName}
                  maxLength={40}
                  onChange={(event) => setDraftName(event.target.value)}
                  onBlur={() => void commitRename(sticker)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void commitRename(sticker);
                    if (event.key === 'Escape') setRenamingId(null);
                  }}
                />
              ) : (
                <button
                  className="sticker-card-name"
                  title="点击改名"
                  onClick={() => {
                    setRenamingId(sticker.id);
                    setDraftName(sticker.name);
                  }}
                >
                  {sticker.name}
                </button>
              )}
              <button
                className="sticker-card-delete"
                aria-label={`删除${sticker.name}`}
                title="删除贴纸"
                onClick={() => void remove(sticker)}
              >
                ×
              </button>
              {onPick ? (
                <button className="sticker-card-put" onClick={() => onPick(sticker)}>
                  贴上墙
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      </aside>

      {studioFile ? (
        <StickerStudio
          file={studioFile}
          onClose={() => setStudioFile(null)}
          onSaved={(sticker) => {
            setStudioFile(null);
            void refresh();
            toast(`已保存贴纸「${sticker.name}」`);
          }}
        />
      ) : null}
    </>
  );
}
