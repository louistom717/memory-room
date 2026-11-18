import { describe, expect, it } from 'vitest';
import { applyClick, clearSelection, rangeIds, selectAll } from '../../src/shared/selection.ts';

const order = ['a', 'b', 'c', 'd', 'e'];

describe('照片快捷多选', () => {
  it('rangeIds 返回锚点到目标的连续区间，顺序无关', () => {
    expect(rangeIds(order, 'b', 'd')).toEqual(['b', 'c', 'd']);
    expect(rangeIds(order, 'd', 'b')).toEqual(['b', 'c', 'd']);
    expect(rangeIds(order, 'b', 'b')).toEqual(['b']);
    expect(rangeIds(order, 'b', 'z')).toEqual([]);
  });

  it('Shift 点击把区间并入已选，且锚点保持不变，可继续拉大区间', () => {
    const first = applyClick([], order, 'b', { anchor: null });
    expect(first).toEqual({ selected: ['b'], anchor: 'b' });

    const second = applyClick(first.selected, order, 'd', { shift: true, anchor: first.anchor });
    expect(second.selected).toEqual(['b', 'c', 'd']);
    expect(second.anchor).toBe('b');

    const third = applyClick(second.selected, order, 'e', { shift: true, anchor: second.anchor });
    expect(third.selected).toEqual(['b', 'c', 'd', 'e']);
  });

  it('Shift 点击会保留此前选中的其他照片，不覆盖已有选择', () => {
    const result = applyClick(['a', 'b'], order, 'd', { shift: true, anchor: 'b' });
    expect(result.selected).toEqual(['a', 'b', 'c', 'd']);
  });

  it('普通点击切换单张，再次点击取消', () => {
    const added = applyClick([], order, 'c');
    expect(added.selected).toEqual(['c']);
    const removed = applyClick(added.selected, order, 'c', { anchor: added.anchor });
    expect(removed.selected).toEqual([]);
  });

  it('单选模式下只保留最后点击的一张', () => {
    const result = applyClick(['a'], order, 'c', { multiple: false });
    expect(result.selected).toEqual(['c']);
  });

  it('全选合并当前页照片且去重，清空返回空数组', () => {
    expect(selectAll(order, ['b'])).toEqual(['b', 'a', 'c', 'd', 'e']);
    expect(selectAll(order, order)).toEqual(order);
    expect(clearSelection()).toEqual([]);
  });
});
