import { useEffect, useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { api, thumbUrl } from '../api.ts';
import { formatDateCN } from '../lib/format.ts';
import type { PostcardData } from '../../shared/types.ts';

export function PostcardOverlay({ onOpenCalendar }: { onOpenCalendar: (date: string) => void }) {
  const [visible, setVisible] = useState(false);
  const [postcard, setPostcard] = useState<PostcardData | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .postcard()
      .then((data) => {
        if (cancelled) return;
        setPostcard(data.postcard);
        if (data.postcard && data.shownOn !== data.today) setVisible(true);
        setChecked(true);
      })
      .catch(() => setChecked(true));
    return () => {
      cancelled = true;
    };
  }, []);

  const photoQueries = useQueries({
    queries: (postcard?.photoIds ?? []).slice(0, 3).map((id) => ({
      queryKey: ['photo', id],
      queryFn: () => api.photo(id),
      enabled: visible,
    })),
  });

  if (!checked || !visible || !postcard) return null;

  const close = () => {
    setVisible(false);
    void api.markPostcardSeen().catch(() => undefined);
  };

  const photos = photoQueries.map((q) => q.data).filter((p) => p !== undefined);

  return (
    <>
      <div className="scrim postcard-scrim" onClick={close} />
      <div className="postcard" role="dialog" aria-label="去年的今天">
        <p className="eyebrow">去年的今天</p>
        <h2 className="postcard-title">{formatDateCN(postcard.date)}</h2>
        <div className={`postcard-photos count-${Math.min(3, photos.length)}`}>
          {photos.map((photo) => (
            <img key={photo.id} src={thumbUrl(photo, '640')} alt={photo.originalName} />
          ))}
        </div>
        <p className="postcard-line">
          这是 {postcard.year} 年前的今天。有些日子会自己回来找你。
        </p>
        <div className="postcard-actions">
          <button className="btn ghost small" onClick={close}>
            收下
          </button>
          <button
            className="btn small"
            onClick={() => {
              close();
              onOpenCalendar(postcard.date);
            }}
          >
            去日历看看
          </button>
        </div>
      </div>
    </>
  );
}
