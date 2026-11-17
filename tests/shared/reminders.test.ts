import { describe, expect, it } from 'vitest';
import { buildPostcard, upcomingReminders } from '../../src/shared/reminders.ts';
import { nextYearlyDate } from '../../src/shared/dates.ts';
import type { Note, Photo } from '../../src/shared/types.ts';

function photo(id: string, takenAt: string, deletedAt: string | null = null): Photo {
  return {
    id,
    originalName: `${id}.jpg`,
    originalPath: `originals/${id}.jpg`,
    thumbPath: `thumbs/${id}_640.webp`,
    thumbs: {
      '240': `thumbs/${id}_240.webp`,
      '640': `thumbs/${id}_640.webp`,
      '1600': `thumbs/${id}_1600.webp`,
    },
    takenAt,
    takenAtSource: 'exif',
    importedAt: '2026-01-01T00:00:00.000Z',
    width: 100,
    height: 100,
    fileSize: 1000,
    hash: `sha256:${id}`,
    mimeType: 'image/jpeg',
    accentColor: '#888888',
    deletedAt,
  };
}

function note(id: string, month: number, day: number, text = '一段随笔'): Note {
  return {
    id,
    text,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    photoIds: [],
    sourceModule: 'home',
    calendarReminder: { enabled: true, month, day, repeatYearly: true },
  };
}

describe('共享提醒逻辑', () => {
  it('去年的今天优先取恰好一年前，其次取更早且最近的一年', () => {
    const today = '2026-11-17';
    const photos = [
      photo('a', '2024-11-17T10:00:00'),
      photo('b', '2025-11-17T10:00:00'),
      photo('c', '2023-11-16T10:00:00'),
    ];
    const exact = buildPostcard(photos, today);
    expect(exact).not.toBeNull();
    expect(exact!.date).toBe('2025-11-17');
    expect(exact!.photoIds).toEqual(['b']);

    const fallback = buildPostcard(photos.filter((p) => p.id !== 'b'), today);
    expect(fallback!.date).toBe('2024-11-17');
    expect(fallback!.photoIds).toEqual(['a']);

    expect(buildPostcard([], today)).toBeNull();
    expect(buildPostcard([photo('d', '2026-11-17T10:00:00')], today)).toBeNull();
    expect(buildPostcard([photo('e', '2025-11-17T10:00:00', '2026-01-01T00:00:00.000Z')], today)).toBeNull();
  });

  it('被撤出日历的照片不会出现在去年的今天', () => {
    const photos = [photo('a', '2025-11-17T10:00:00'), photo('b', '2025-11-17T11:00:00')];
    const card = buildPostcard(photos, '2026-11-17', [{ photoId: 'a', date: '2025-11-17' }]);
    expect(card!.photoIds).toEqual(['b']);
    expect(buildPostcard(photos, '2026-11-17', [
      { photoId: 'a', date: '2025-11-17' },
      { photoId: 'b', date: '2025-11-17' },
    ])).toBeNull();
  });

  it('年度提醒按下一次发生日排序并截断条数', () => {
    const today = '2026-11-17';
    const notes = [note('n1', 12, 31), note('n2', 11, 17), note('n3', 1, 2), note('n4', 11, 20)];
    const entries = upcomingReminders(notes, today, 3);
    expect(entries).toHaveLength(3);
    expect(entries[0].noteId).toBe('n2');
    expect(entries[0].daysAhead).toBe(0);
    expect(entries[1].nextDate).toBe('2026-11-20');
    expect(entries[2].nextDate).toBe('2026-12-31');
  });

  it('2 月 29 日的提醒在平年落到 2 月 28 日', () => {
    expect(nextYearlyDate(2, 29, '2027-02-01')).toBe('2027-02-28');
    expect(nextYearlyDate(2, 29, '2028-02-01')).toBe('2028-02-29');
    expect(nextYearlyDate(2, 29, '2028-03-01')).toBe('2029-02-28');
  });
});
