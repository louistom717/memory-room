export function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function todayKey(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

/** takenAt 以「本地墙上时间」保存，直接截取日期部分，不做时区换算。 */
export function dateKeyOf(takenAt: string): string {
  return takenAt.slice(0, 10);
}

export function monthDayOf(takenAt: string): { month: number; day: number } {
  return { month: Number(takenAt.slice(5, 7)), day: Number(takenAt.slice(8, 10)) };
}

export function yearOf(dateKey: string): number {
  return Number(dateKey.slice(0, 4));
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function clampDay(year: number, month: number, day: number): number {
  return Math.min(day, daysInMonth(year, month));
}

export function dateDiffDays(fromKey: string, toKey: string): number {
  const [fy, fm, fd] = fromKey.split('-').map(Number);
  const [ty, tm, td] = toKey.split('-').map(Number);
  const a = Date.UTC(fy, fm - 1, fd);
  const b = Date.UTC(ty, tm - 1, td);
  return Math.round((b - a) / 86_400_000);
}

export function nextYearlyDate(month: number, day: number, today: string): string {
  const year = yearOf(today);
  const thisYear = `${year}-${pad2(month)}-${pad2(clampDay(year, month, day))}`;
  if (thisYear >= today) return thisYear;
  const nextYear = year + 1;
  return `${nextYear}-${pad2(month)}-${pad2(clampDay(nextYear, month, day))}`;
}

export function formatCN(dateKey: string): string {
  return `${yearOf(dateKey)} 年 ${Number(dateKey.slice(5, 7))} 月 ${Number(dateKey.slice(8, 10))} 日`;
}

export function greeting(now: Date = new Date()): string {
  const h = now.getHours();
  if (h < 5) return '夜深了';
  if (h < 11) return '早上好';
  if (h < 14) return '中午好';
  if (h < 18) return '下午好';
  return '晚上好';
}

export function nowIso(): string {
  return new Date().toISOString();
}

/** 把 UTC ISO 时间转成本机时区的日期键（随笔等系统时间用）。 */
export function localDateKeyFromIso(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return todayKey(d);
}

export function localNowKey(): string {
  const d = new Date();
  return `${todayKey(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}
