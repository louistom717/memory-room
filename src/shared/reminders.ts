import type { Note, Photo, PostcardData, ReminderEntry } from './types.ts';
import { dateDiffDays, dateKeyOf, monthDayOf, nextYearlyDate, pad2, yearOf } from './dates.ts';

export function upcomingReminders(
  notes: Note[],
  today: string,
  limit = 8,
): ReminderEntry[] {
  const entries: ReminderEntry[] = [];
  for (const note of notes) {
    const r = note.calendarReminder;
    if (!r || !r.enabled || !r.repeatYearly) continue;
    const nextDate = nextYearlyDate(r.month, r.day, today);
    entries.push({
      noteId: note.id,
      noteText: note.text.replace(/\s+/g, ' ').trim().slice(0, 60),
      month: r.month,
      day: r.day,
      nextDate,
      daysAhead: dateDiffDays(today, nextDate),
    });
  }
  entries.sort((a, b) => a.nextDate.localeCompare(b.nextDate) || a.noteId.localeCompare(b.noteId));
  return entries.slice(0, limit);
}

/**
 * 「去年的今天」：优先恰好一年前；否则退到更早年份里最近的一年；都没有则 null。
 * hidden 为被撤出日历的 { photoId, date } 集合。
 */
export function buildPostcard(
  photos: Photo[],
  today: string,
  hidden: { photoId: string; date: string }[] = [],
): PostcardData | null {
  const month = today.slice(5, 7);
  const day = today.slice(8, 10);
  const hiddenSet = new Set(hidden.map((h) => `${h.photoId}@${h.date}`));
  const currentYear = yearOf(today);
  const buckets = new Map<number, string[]>();

  for (const photo of photos) {
    if (photo.deletedAt) continue;
    const key = dateKeyOf(photo.takenAt);
    if (key.slice(5, 7) !== month || key.slice(8, 10) !== day) continue;
    const year = yearOf(key);
    if (year >= currentYear) continue;
    if (hiddenSet.has(`${photo.id}@${key}`)) continue;
    const list = buckets.get(year) ?? [];
    list.push(photo.id);
    buckets.set(year, list);
  }

  if (buckets.size === 0) return null;
  const exact = currentYear - 1;
  const year = buckets.has(exact) ? exact : Math.max(...buckets.keys());
  const photoIds = buckets.get(year)!.slice(0, 8);
  return {
    date: `${year}-${pad2(Number(month))}-${pad2(Number(day))}`,
    year,
    photoIds,
  };
}

export function reminderForNote(note: Note): { month: number; day: number } | null {
  if (!note.calendarReminder || !note.calendarReminder.enabled) return null;
  return { month: note.calendarReminder.month, day: note.calendarReminder.day };
}

export function noteFallbackMonthDay(note: Note): { month: number; day: number } {
  const created = new Date(note.createdAt);
  return { month: created.getMonth() + 1, day: created.getDate() };
}
