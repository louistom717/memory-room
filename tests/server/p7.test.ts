import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  cleanupDir,
  importOne,
  startServer,
  tempDir,
  type TestServer,
} from './helpers.ts';
import { dateDiffDays, nextYearlyDate, todayKey } from '../../src/shared/dates.ts';

async function setTakenAt(server: TestServer, photoId: string, takenAt: string): Promise<void> {
  await server.store.update(['photos'], (draft) => {
    const photo = draft.photos.find((p) => p.id === photoId)!;
    photo.takenAt = takenAt;
    photo.takenAtSource = 'exif';
  });
}

async function setNoteTime(server: TestServer, noteId: string, iso: string): Promise<void> {
  await server.store.update(['notes'], (draft) => {
    const note = draft.notes.find((n) => n.id === noteId)!;
    note.createdAt = iso;
    note.updatedAt = iso;
  });
}

describe('P7 日历与提醒', () => {
  let dataDir: string;
  let server: TestServer;

  beforeEach(async () => {
    dataDir = await tempDir('memory-p7-');
    server = await startServer(dataDir);
  });

  afterEach(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  it('月视图按拍摄日期打点、带上当天随笔，且不串到别的月份', async () => {
    const photo = await importOne(server.app, 'nov.jpg', '#224466');
    await setTakenAt(server, photo.id, '2025-11-05T09:30:00');

    const note = (
      await server.app.inject({
        method: 'POST',
        url: '/api/notes',
        payload: { text: '那天的风比记忆里更咸' },
      })
    ).json();
    await setNoteTime(server, note.id, '2025-11-07T12:00:00.000Z');

    const res = await server.app.inject({ method: 'GET', url: '/api/calendar?month=2025-11' });
    expect(res.statusCode).toBe(200);
    const data = res.json();
    expect(data.view).toBe('month');
    expect(data.month).toBe('2025-11');

    const day5 = data.days.find((d: { date: string }) => d.date === '2025-11-05');
    expect(day5).toBeTruthy();
    expect(day5.photoIds).toEqual([photo.id]);
    expect(day5.photos).toHaveLength(1);
    expect(day5.photos[0].id).toBe(photo.id);

    const day7 = data.days.find((d: { date: string }) => d.date === '2025-11-07');
    expect(day7).toBeTruthy();
    expect(day7.notes.map((n: { id: string }) => n.id)).toContain(note.id);
    expect(day7.notes[0].text).toBe('那天的风比记忆里更咸');

    expect(data.days.every((d: { date: string }) => d.date.startsWith('2025-11'))).toBe(true);

    const otherMonth = (await server.app.inject({ method: 'GET', url: '/api/calendar?month=2025-10' })).json();
    expect(otherMonth.days.find((d: { date: string }) => d.date === '2025-11-05')).toBeUndefined();
    expect(otherMonth.days).toHaveLength(0);

    const badMonth = await server.app.inject({ method: 'GET', url: '/api/calendar?month=2025-13' });
    expect(badMonth.statusCode).toBe(400);
    expect(badMonth.json().error.code).toBe('BAD_REQUEST');
  });

  it('勾选记入日历后出现菱形标记与提醒；取消后标记和提醒消失但随笔保留', async () => {
    const month = 12;
    const day = 24;
    const today = todayKey();
    const next = nextYearlyDate(month, day, today);

    const note = (
      await server.app.inject({
        method: 'POST',
        url: '/api/notes',
        payload: { text: '每年这一天都会想起海边', calendarReminder: { enabled: true, month, day } },
      })
    ).json();
    expect(note.calendarReminder).toMatchObject({ enabled: true, month, day, repeatYearly: true });

    const monthData = (await server.app.inject({ method: 'GET', url: `/api/calendar?month=${next.slice(0, 7)}` })).json();
    const target = monthData.days.find((d: { date: string }) => d.date === next);
    expect(target).toBeTruthy();
    expect(target.reminderNoteIds).toContain(note.id);
    expect(target.notes.map((n: { id: string }) => n.id)).toContain(note.id);

    const reminders = (await server.app.inject({ method: 'GET', url: '/api/calendar/reminders?limit=8' })).json();
    const entry = reminders.find((r: { noteId: string }) => r.noteId === note.id);
    expect(entry).toBeTruthy();
    expect(entry.nextDate).toBe(next);
    expect(entry.daysAhead).toBe(dateDiffDays(today, next));
    expect(entry.noteText).toContain('海边');

    const yearData = (
      await server.app.inject({ method: 'GET', url: `/api/calendar?year=${next.slice(0, 4)}` })
    ).json();
    expect(yearData.months).toHaveLength(12);
    const slot = yearData.months[month - 1];
    expect(slot.reminderCount).toBeGreaterThanOrEqual(1);
    expect(slot.reminderDays).toContain(day);

    const cleared = await server.app.inject({
      method: 'PATCH',
      url: `/api/notes/${note.id}`,
      payload: { calendarReminder: null },
    });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json().calendarReminder).toBeNull();

    const monthAfter = (await server.app.inject({ method: 'GET', url: `/api/calendar?month=${next.slice(0, 7)}` })).json();
    const targetAfter = monthAfter.days.find((d: { date: string }) => d.date === next);
    if (targetAfter) {
      expect(targetAfter.reminderNoteIds).not.toContain(note.id);
    }

    const remindersAfter = (await server.app.inject({ method: 'GET', url: '/api/calendar/reminders?limit=8' })).json();
    expect(remindersAfter.some((r: { noteId: string }) => r.noteId === note.id)).toBe(false);

    const kept = await server.app.inject({ method: 'GET', url: `/api/notes/${note.id}` });
    expect(kept.statusCode).toBe(200);
    expect(kept.json().text).toBe('每年这一天都会想起海边');
  });

  it('撤出照片只影响日历与明信片，照片库和影集不受影响，并可恢复', async () => {
    const today = todayKey();
    const lastYearDate = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;

    const photo = await importOne(server.app, 'last-year.jpg', '#664422');
    await setTakenAt(server, photo.id, `${lastYearDate}T10:00:00`);

    const beforePostcard = (await server.app.inject({ method: 'GET', url: '/api/calendar/postcard' })).json();
    expect(beforePostcard.postcard).toBeTruthy();
    expect(beforePostcard.postcard.photoIds).toContain(photo.id);
    expect(beforePostcard.postcard.date).toBe(lastYearDate);

    const album = (
      await server.app.inject({
        method: 'POST',
        url: '/api/albums',
        payload: { title: '去年的海', photoIds: [photo.id] },
      })
    ).json();

    const hide = await server.app.inject({
      method: 'POST',
      url: '/api/calendar/hide',
      payload: { photoId: photo.id, date: lastYearDate },
    });
    expect(hide.statusCode).toBe(200);

    const monthData = (
      await server.app.inject({ method: 'GET', url: `/api/calendar?month=${lastYearDate.slice(0, 7)}` })
    ).json();
    const day = monthData.days.find((d: { date: string }) => d.date === lastYearDate);
    if (day) expect(day.photoIds).not.toContain(photo.id);
    expect(monthData.hidden).toHaveLength(1);
    expect(monthData.hidden[0].photoId).toBe(photo.id);
    expect(monthData.hidden[0].photo?.id).toBe(photo.id);

    const hiddenPostcard = (await server.app.inject({ method: 'GET', url: '/api/calendar/postcard' })).json();
    expect(hiddenPostcard.postcard).toBeNull();

    const photos = (await server.app.inject({ method: 'GET', url: '/api/photos' })).json();
    expect(photos.items.some((p: { id: string }) => p.id === photo.id)).toBe(true);

    const albums = (await server.app.inject({ method: 'GET', url: '/api/albums' })).json();
    expect(albums.find((a: { id: string }) => a.id === album.id)?.photoIds).toEqual([photo.id]);

    const restore = await server.app.inject({
      method: 'DELETE',
      url: `/api/calendar/hide/${photo.id}?date=${lastYearDate}`,
    });
    expect(restore.statusCode).toBe(200);

    const restoredMonth = (
      await server.app.inject({ method: 'GET', url: `/api/calendar?month=${lastYearDate.slice(0, 7)}` })
    ).json();
    const restoredDay = restoredMonth.days.find((d: { date: string }) => d.date === lastYearDate);
    expect(restoredDay.photoIds).toContain(photo.id);
    expect(restoredMonth.hidden).toHaveLength(0);

    const restoredPostcard = (await server.app.inject({ method: 'GET', url: '/api/calendar/postcard' })).json();
    expect(restoredPostcard.postcard?.photoIds).toContain(photo.id);

    const badDate = await server.app.inject({
      method: 'POST',
      url: '/api/calendar/hide',
      payload: { photoId: photo.id, date: '2025/01/01' },
    });
    expect(badDate.statusCode).toBe(400);
  });

  it('年视图按月汇总照片与提醒，并给出有数据的日期；非法年份被拒绝', async () => {
    const first = await importOne(server.app, 'spring.jpg', '#336633');
    const second = await importOne(server.app, 'autumn.jpg', '#663311');
    await setTakenAt(server, first.id, '2025-03-12T08:00:00');
    await setTakenAt(server, second.id, '2025-11-05T18:20:00');

    await server.app.inject({
      method: 'POST',
      url: '/api/notes',
      payload: { text: '冬至的约定', calendarReminder: { enabled: true, month: 12, day: 22 } },
    });

    const res = await server.app.inject({ method: 'GET', url: '/api/calendar?year=2025' });
    expect(res.statusCode).toBe(200);
    const data = res.json();
    expect(data.view).toBe('year');
    expect(data.year).toBe(2025);
    expect(data.months).toHaveLength(12);

    expect(data.months[2].photoCount).toBe(1);
    expect(data.months[2].photoDays).toEqual([12]);
    expect(data.months[10].photoCount).toBe(1);
    expect(data.months[10].photoDays).toEqual([5]);
    expect(data.months[0].photoCount).toBe(0);
    expect(data.months[0].photoDays).toEqual([]);

    expect(data.months[11].reminderCount).toBe(1);
    expect(data.months[11].reminderDays).toEqual([22]);

    const bad = await server.app.inject({ method: 'GET', url: '/api/calendar?year=1899' });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.code).toBe('BAD_REQUEST');
  });

  it('去年的今天：没有照片不出现；命中后每天只自动弹一次，重启后仍记住', async () => {
    const empty = (await server.app.inject({ method: 'GET', url: '/api/calendar/postcard' })).json();
    expect(empty.postcard).toBeNull();
    expect(empty.shownOn).toBeNull();

    const today = todayKey();
    const lastYearDate = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;
    const photo = await importOne(server.app, 'same-day.jpg', '#445566');
    await setTakenAt(server, photo.id, `${lastYearDate}T15:40:00`);

    const fresh = (await server.app.inject({ method: 'GET', url: '/api/calendar/postcard' })).json();
    expect(fresh.postcard?.date).toBe(lastYearDate);
    expect(fresh.postcard?.year).toBe(Number(today.slice(0, 4)) - 1);
    expect(fresh.today).toBe(today);
    expect(fresh.shownOn).not.toBe(today);

    const seen = await server.app.inject({ method: 'POST', url: '/api/calendar/postcard/seen' });
    expect(seen.statusCode).toBe(200);

    const after = (await server.app.inject({ method: 'GET', url: '/api/calendar/postcard' })).json();
    expect(after.shownOn).toBe(today);

    await server.close();
    server = await startServer(dataDir);
    const restarted = (await server.app.inject({ method: 'GET', url: '/api/calendar/postcard' })).json();
    expect(restarted.shownOn).toBe(today);
    expect(restarted.postcard?.photoIds).toContain(photo.id);
  });

  it('首页的近期提醒与日历提醒同一数据来源，取最新三条', async () => {
    const today = todayKey();
    for (const [month, day, text] of [
      [9, 1, '九月的第一封信'],
      [10, 2, '十月的第二封信'],
      [11, 20, '十一月的第三封信'],
      [12, 31, '跨年夜的信'],
    ] as [number, number, string][]) {
      await server.app.inject({
        method: 'POST',
        url: '/api/notes',
        payload: { text, calendarReminder: { enabled: true, month, day } },
      });
    }

    const home = (await server.app.inject({ method: 'GET', url: '/api/home' })).json();
    expect(home.reminders).toHaveLength(3);
    const expected = home.reminders.map((r: { nextDate: string }) => r.nextDate);
    for (let i = 1; i < expected.length; i += 1) {
      expect(expected[i - 1] <= expected[i]).toBe(true);
    }
    for (const item of home.reminders) {
      expect(dateDiffDays(today, item.nextDate)).toBeGreaterThanOrEqual(0);
    }

    const calendarReminders = (await server.app.inject({ method: 'GET', url: '/api/calendar/reminders?limit=8' })).json();
    expect(calendarReminders).toHaveLength(4);
    expect(calendarReminders[0].nextDate).toBe(home.reminders[0].nextDate);
  });
});
