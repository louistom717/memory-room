/** 把 items 中 from 位置的元素移动到 to 位置，越界或原地不动时原样返回。 */
export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= items.length || to < 0 || to >= items.length) return items;
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** 把 item 插到 index 位置（从 0 开始），越界时夹到首尾；不修改原数组。 */
export function insertAt<T>(items: T[], index: number, item: T): T[] {
  const at = Math.min(Math.max(index, 0), items.length);
  return [...items.slice(0, at), item, ...items.slice(at)];
}

/** 把用户输入的位置（从 1 开始）夹在 1..length 之间；非法输入返回 null。 */
export function parsePosition(raw: string, length: number): number | null {
  const value = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(value) || length <= 0) return null;
  return Math.min(Math.max(value, 1), length);
}
