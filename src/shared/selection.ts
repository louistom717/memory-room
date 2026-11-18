export interface SelectionResult {
  selected: string[];
  anchor: string;
}

function union(base: string[], extra: string[]): string[] {
  const next = [...base];
  for (const id of extra) if (!next.includes(id)) next.push(id);
  return next;
}

/** 取出 order 中 anchor 到 target 之间的连续区间（含两端）。 */
export function rangeIds(order: string[], anchor: string, target: string): string[] {
  const from = order.indexOf(anchor);
  const to = order.indexOf(target);
  if (from === -1 || to === -1) return [];
  return order.slice(Math.min(from, to), Math.max(from, to) + 1);
}

/**
 * 处理一次点击：
 * - Shift + 点击：把锚点到当前照片的区间并入已选（锚点保持不动，方便继续拉区间）
 * - 普通点击：切换单张
 */
export function applyClick(
  selected: string[],
  order: string[],
  id: string,
  options: { shift?: boolean; anchor?: string | null; multiple?: boolean } = {},
): SelectionResult {
  if (options.multiple === false) return { selected: [id], anchor: id };
  if (options.shift && options.anchor) {
    const range = rangeIds(order, options.anchor, id);
    if (range.length > 0) return { selected: union(selected, range), anchor: options.anchor };
  }
  const next = selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id];
  return { selected: next, anchor: id };
}

/** 全选：把 order 里的照片全部并入已选。 */
export function selectAll(order: string[], selected: string[]): string[] {
  return union(selected, order);
}

/** 清空选择。 */
export function clearSelection(): string[] {
  return [];
}
