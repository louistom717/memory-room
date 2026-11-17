import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, thumbUrl, type CalendarMonthDay } from '../api.ts';
import { useApp } from '../state.ts';
import { daysInMonth, pad2, todayKey } from '../../shared/dates.ts';
import {
  excerpt,
  formatDateCN,
  formatShortDate,
  monthTitle,
  shiftMonth,
  weekdayCN,
} from '../lib/format.ts';
import '../styles/calendar.css';

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

interface Cell {
  date: string;
  day: number;
  inMonth: boolean;
}

function buildCells(month: string): Cell[] {
  const [year, mon] = month.split('-').map(Number);
  const offset = (new Date(year, mon - 1, 1).getDay() + 6) % 7;
  const total = daysInMonth(year, mon);
  const cells: Cell[] = [];
  for (let i = 0; i < 42; i += 1) {
    const date = new Date(year, mon - 1, 1 - offset + i);
    cells.push({
      date: `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`,
      day: date.getDate(),
      inMonth: i >= offset && i < offset + total,
    });
  }
  return cells;
}

export default function CalendarPage() {
  const { openViewer, openNote, toast } = useApp();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const today = todayKey();
  const queryDate = params.get('date');

  const [month, setMonth] = useState(() =>
    queryDate && /^\d{4}-\d{2}-\d{2}$/.test(queryDate) ? queryDate.slice(0, 7) : today.slice(0, 7),
  );
  const [year, setYear] = useState(() =>
    queryDate && /^\d{4}-\d{2}-\d{2}$/.test(queryDate) ? Number(queryDate.slice(0, 4)) : Number(today.slice(0, 4)),
  );
  const [view, setView] = useState<'month' | 'year'>('month');
  const [selected, setSelected] = useState<string | null>(() =>
    queryDate && /^\d{4}-\d{2}-\d{2}$/.test(queryDate) ? queryDate : null,
  );
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [showHidden, setShowHidden] = useState(false);

  useEffect(() => {
    if (!queryDate || !/^\d{4}-\d{2}-\d{2}$/.test(queryDate)) return;
    setMonth(queryDate.slice(0, 7));
    setYear(Number(queryDate.slice(0, 4)));
    setSelected(queryDate);
    setView('month');
  }, [queryDate]);

  const monthQuery = useQuery({
    queryKey: ['calendar', 'month', month],
    queryFn: () => api.calendarMonth(month),
  });
  const yearQuery = useQuery({
    queryKey: ['calendar', 'year', year],
    queryFn: () => api.calendarYear(year),
  });
  const remindersQuery = useQuery({
    queryKey: ['calendar', 'reminders'],
    queryFn: () => api.reminders(8),
  });
  const postcardQuery = useQuery({
    queryKey: ['calendar', 'postcard'],
    queryFn: api.postcard,
  });

  const postcard = postcardQuery.data?.postcard ?? null;
  const postcardPhotosQuery = useQuery({
    queryKey: ['calendar', 'postcard-photos', postcard?.photoIds.join(',') ?? ''],
    queryFn: () => api.photosByIds(postcard?.photoIds ?? []),
    enabled: Boolean(postcard && postcard.photoIds.length > 0),
  });

  const dayMap = useMemo(
    () => new Map<string, CalendarMonthDay>((monthQuery.data?.days ?? []).map((day) => [day.date, day])),
    [monthQuery.data],
  );
  const cells = useMemo(() => buildCells(month), [month]);
  const selectedDay = selected ? dayMap.get(selected) : undefined;
  const hidden = monthQuery.data?.hidden ?? [];
  const reminders = remindersQuery.data ?? [];
  const postcardPhotos = postcardPhotosQuery.data?.items ?? [];

  useEffect(() => {
    if (!selected) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelected(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected]);

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['calendar'] }),
      queryClient.invalidateQueries({ queryKey: ['home'] }),
    ]);

  const jumpTo = (nextMonth: string) => {
    setMonth(nextMonth);
    setYear(Number(nextMonth.slice(0, 4)));
    setSelected(null);
  };

  const openDay = (date: string) => {
    setSelected(date);
    setDraft('');
    setShowHidden(false);
    if (date.slice(0, 7) !== month) {
      setMonth(date.slice(0, 7));
      setYear(Number(date.slice(0, 4)));
    }
  };

  const goToday = () => {
    setMonth(today.slice(0, 7));
    setYear(Number(today.slice(0, 4)));
    setSelected(today);
    setView('month');
  };

  const saveNote = async () => {
    const text = draft.trim();
    if (!text || !selected) return;
    setSaving(true);
    try {
      await api.createNote({ text, sourceModule: 'home' });
      setDraft('');
      await refresh();
      toast('随笔已记下');
    } catch (err) {
      toast((err as ApiError).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const hidePhoto = async (photoId: string, date: string) => {
    try {
      await api.hidePhotoFromCalendar(photoId, date);
      await refresh();
      toast('已从日历撤出，照片仍在照片库');
    } catch (err) {
      toast((err as ApiError).message, 'error');
    }
  };

  const restorePhoto = async (photoId: string, date: string) => {
    try {
      await api.unhidePhotoFromCalendar(photoId, date);
      await refresh();
      toast('已恢复显示');
    } catch (err) {
      toast((err as ApiError).message, 'error');
    }
  };

  const clearReminder = async (noteId: string) => {
    try {
      await api.updateNote(noteId, { calendarReminder: null });
      await refresh();
      toast('已取消每年提醒，随笔仍然保留');
    } catch (err) {
      toast((err as ApiError).message, 'error');
    }
  };

  return (
    <div className="page calendar-page">
      <div className="page-inner page-pad calendar">
        <header className="cal-toolbar">
          <div>
            <p className="eyebrow">日历</p>
            <h1>日子</h1>
          </div>
          <div className="cal-controls">
            <button
              className="cal-step"
              aria-label={view === 'month' ? '上一个月' : '上一年'}
              onClick={() => {
                if (view === 'month') jumpTo(shiftMonth(month, -1));
                else setYear((prev) => prev - 1);
              }}
            >
              ‹
            </button>
            <span className="cal-caption">{view === 'month' ? monthTitle(month) : `${year} 年`}</span>
            <button
              className="cal-step"
              aria-label={view === 'month' ? '下一个月' : '下一年'}
              onClick={() => {
                if (view === 'month') jumpTo(shiftMonth(month, 1));
                else setYear((prev) => prev + 1);
              }}
            >
              ›
            </button>
            <button className="btn ghost small" onClick={goToday}>
              今天
            </button>
            <div className="cal-switch" role="group" aria-label="视图切换">
              <button className={view === 'month' ? 'on' : ''} onClick={() => setView('month')}>
                月
              </button>
              <button
                className={view === 'year' ? 'on' : ''}
                onClick={() => {
                  setView('year');
                  setYear(Number(month.slice(0, 4)));
                }}
              >
                年
              </button>
            </div>
          </div>
        </header>

        {postcard && (
          <section className="cal-postcard">
            <div className="cal-postcard-copy">
              <p className="eyebrow">去年的今天</p>
              <h3>{formatDateCN(postcard.date)}</h3>
              <p className="muted small">
                {postcard.year} 年前的这一天，留下 {postcard.photoIds.length} 张照片。
              </p>
              <button className="btn ghost small" onClick={() => openDay(postcard.date)}>
                回到那一天
              </button>
            </div>
            <div className="cal-postcard-photos">
              {postcardPhotos.slice(0, 3).map((photo) => (
                <button key={photo.id} onClick={() => openViewer(photo.id)}>
                  <img src={thumbUrl(photo, '240')} alt={photo.originalName} />
                </button>
              ))}
            </div>
          </section>
        )}

        {view === 'month' ? (
          <section className="cal-sheet" aria-label={monthTitle(month)}>
            <div className="cal-weekdays">
              {WEEKDAYS.map((label) => (
                <span key={label}>{label}</span>
              ))}
            </div>
            <div className="cal-grid">
              {cells.map((cell) => {
                const day = dayMap.get(cell.date);
                const classes = [
                  'cal-cell',
                  cell.inMonth ? '' : 'outside',
                  cell.date === today ? 'is-today' : '',
                  selected === cell.date ? 'is-selected' : '',
                ]
                  .filter(Boolean)
                  .join(' ');
                return (
                  <button key={cell.date} className={classes} onClick={() => openDay(cell.date)}>
                    <span className="cell-num">{cell.day}</span>
                    <span className="cell-marks">
                      {day && day.photoIds.length > 0 && (
                        <i className="cell-dot" title={`${day.photoIds.length} 张照片`} />
                      )}
                      {day && day.reminderNoteIds.length > 0 && <i className="cell-diamond" title="每年提醒" />}
                    </span>
                  </button>
                );
              })}
            </div>
            {monthQuery.isLoading && <p className="cal-hint muted small">正在翻这本日历…</p>}
          </section>
        ) : (
          <section className="cal-year" aria-label={`${year} 年`}>
            {(yearQuery.data?.months ?? []).map((slot) => {
              const key = `${year}-${pad2(slot.month)}`;
              return (
                <div className="year-month" key={slot.month}>
                  <button
                    className="year-month-head"
                    onClick={() => {
                      setMonth(key);
                      setView('month');
                      setSelected(null);
                    }}
                  >
                    <span>{slot.month} 月</span>
                    <i>
                      {slot.photoCount > 0 ? `${slot.photoCount} 张` : '—'}
                      {slot.reminderCount > 0 ? ` · ${slot.reminderCount} 个提醒` : ''}
                    </i>
                  </button>
                  <div className="year-mini">
                    {WEEKDAYS.map((label) => (
                      <span key={label} className="mini-week">
                        {label}
                      </span>
                    ))}
                    {buildCells(key).map((cell) => (
                      <button
                        key={cell.date}
                        className={[
                          'mini-cell',
                          cell.inMonth ? '' : 'outside',
                          cell.date === today ? 'is-today' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        disabled={!cell.inMonth}
                        onClick={() => openDay(cell.date)}
                      >
                        <span>{cell.day}</span>
                        {cell.inMonth && slot.photoDays.includes(cell.day) && <i className="cell-dot" />}
                        {cell.inMonth && slot.reminderDays.includes(cell.day) && <i className="cell-diamond" />}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
            {yearQuery.isLoading && <p className="cal-hint muted small">正在翻这一年的日历…</p>}
          </section>
        )}

        <section className="cal-reminders">
          <div className="section-head">
            <h3>即将到来的日子</h3>
            <span className="muted small">来自勾选了「记入日历」的随笔</span>
          </div>
          {reminders.length === 0 ? (
            <p className="muted small cal-empty">
              还没有年度提醒。在随笔或便签里勾选「记入日历」，每年这一天都会重新出现。
            </p>
          ) : (
            <div className="reminder-list">
              {reminders.map((item) => (
                <button key={item.noteId} className="reminder-row" onClick={() => openDay(item.nextDate)}>
                  <span className="reminder-date">
                    {item.month} 月 {item.day} 日
                    <i>{item.daysAhead === 0 ? '就是今天' : `${item.daysAhead} 天后`}</i>
                  </span>
                  <span className="reminder-text">{excerpt(item.noteText, 46)}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {selected && (
        <>
          <div className="scrim" onClick={() => setSelected(null)} />
          <aside className="cal-panel" role="dialog" aria-label={`${formatDateCN(selected)} 的当天`}>
            <header className="cal-panel-head">
              <div>
                <p className="eyebrow">{weekdayCN(selected)}</p>
                <h2>{formatDateCN(selected)}</h2>
              </div>
              <button className="icon-btn plain" aria-label="关闭" onClick={() => setSelected(null)}>
                ×
              </button>
            </header>

            <div className="cal-panel-body">
              <div className="panel-section">
                <h4>这天的照片</h4>
                {selectedDay && selectedDay.photos.length > 0 ? (
                  <div className="panel-photos">
                    {selectedDay.photos.map((photo) => (
                      <figure key={photo.id}>
                        <button onClick={() => openViewer(photo.id)}>
                          <img src={thumbUrl(photo, '640')} alt={photo.originalName} loading="lazy" />
                        </button>
                        <figcaption>
                          <button className="btn text small" onClick={() => void hidePhoto(photo.id, selected)}>
                            从日历撤出
                          </button>
                        </figcaption>
                      </figure>
                    ))}
                  </div>
                ) : (
                  <p className="muted small">这一天没有照片。</p>
                )}
              </div>

              <div className="panel-section">
                <h4>这一天的随笔</h4>
                {selectedDay && selectedDay.notes.length > 0 ? (
                  <div className="panel-notes">
                    {selectedDay.notes.map((note) => (
                      <div key={note.id} className="panel-note">
                        <button className="panel-note-text" onClick={() => openNote(note.id)}>
                          {excerpt(note.text, 96)}
                        </button>
                        {note.calendarReminder?.enabled && (
                          <div className="panel-note-flag">
                            <span>
                              每年 {note.calendarReminder.month} 月 {note.calendarReminder.day} 日提醒
                            </span>
                            <button className="btn text small" onClick={() => void clearReminder(note.id)}>
                              取消提醒
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="muted small">这一天还没有随笔。</p>
                )}

                <div className="panel-compose">
                  <textarea
                    className="textarea"
                    placeholder="给这一天留一句话…"
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                  />
                  <button
                    className="btn small"
                    disabled={saving || !draft.trim()}
                    onClick={() => void saveNote()}
                  >
                    记下
                  </button>
                </div>
              </div>

              {hidden.length > 0 && (
                <div className="panel-section panel-hidden">
                  <button className="panel-hidden-head" onClick={() => setShowHidden((prev) => !prev)}>
                    已从日历撤出 {hidden.length} 张
                    <span>{showHidden ? '收起' : '展开'}</span>
                  </button>
                  {showHidden &&
                    hidden.map((entry) => (
                      <div key={`${entry.photoId}@${entry.date}`} className="hidden-row">
                        {entry.photo ? (
                          <img src={thumbUrl(entry.photo, '240')} alt={entry.photo.originalName} />
                        ) : (
                          <span className="hidden-missing" />
                        )}
                        <span className="hidden-date">{formatShortDate(entry.date)}</span>
                        <button
                          className="btn text small"
                          onClick={() => void restorePhoto(entry.photoId, entry.date)}
                        >
                          恢复显示
                        </button>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </aside>
        </>
      )}
    </div>
  );
}
