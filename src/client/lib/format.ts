export function formatDateCN(value: string | null | undefined): string {
  if (!value) return '';
  const key = value.slice(0, 10);
  const [y, m, d] = key.split('-');
  if (!y || !m || !d) return value;
  return `${y} 年 ${Number(m)} 月 ${Number(d)} 日`;
}

export function formatShortDate(value: string | null | undefined): string {
  if (!value) return '';
  const key = value.slice(0, 10);
  const [y, m, d] = key.split('-');
  if (!y || !m || !d) return value;
  return `${Number(m)} 月 ${Number(d)} 日 · ${y}`;
}

export function formatTime(value: string | null | undefined): string {
  if (!value) return '';
  const key = value.slice(11, 16);
  return key || '';
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

export function weekdayCN(dateKey: string): string {
  const date = new Date(`${dateKey}T00:00:00`);
  return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][date.getDay()] ?? '';
}

export function greetingFor(date = new Date()): string {
  const hour = date.getHours();
  if (hour < 5) return '夜深了';
  if (hour < 9) return '早上好';
  if (hour < 12) return '上午好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
}

export function excerpt(text: string, max = 52): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}

export function monthKeyOf(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function shiftMonth(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const date = new Date(y, m - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function monthTitle(monthKey: string): string {
  const [y, m] = monthKey.split('-');
  return `${y} 年 ${Number(m)} 月`;
}
