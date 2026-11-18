import { describe, expect, it } from 'vitest';
import { insertAt, moveItem, parsePosition } from '../../src/shared/order.ts';

describe('影集排序', () => {
  it('moveItem 把照片移到目标位置，其余顺序保持不变', () => {
    const ids = ['a', 'b', 'c', 'd'];
    expect(moveItem(ids, 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveItem(ids, 3, 0)).toEqual(['d', 'a', 'b', 'c']);
    expect(ids).toEqual(['a', 'b', 'c', 'd']);
  });

  it('moveItem 越界或原地移动时原样返回', () => {
    const ids = ['a', 'b', 'c'];
    expect(moveItem(ids, 1, 1)).toBe(ids);
    expect(moveItem(ids, -1, 0)).toBe(ids);
    expect(moveItem(ids, 0, 3)).toBe(ids);
  });

  it('insertAt 把新页插到指定位置，首尾越界时自动夹取', () => {
    const pages = ['p1', 'p2', 'p3'];
    expect(insertAt(pages, 1, 'new')).toEqual(['p1', 'new', 'p2', 'p3']);
    expect(insertAt(pages, 3, 'new')).toEqual(['p1', 'p2', 'p3', 'new']);
    expect(insertAt(pages, 0, 'new')).toEqual(['new', 'p1', 'p2', 'p3']);
    expect(insertAt(pages, 99, 'new')).toEqual(['p1', 'p2', 'p3', 'new']);
    expect(insertAt(pages, -3, 'new')).toEqual(['new', 'p1', 'p2', 'p3']);
    expect(pages).toEqual(['p1', 'p2', 'p3']);
  });

  it('parsePosition 接受用户输入的位置并夹在有效范围内', () => {
    expect(parsePosition('3', 5)).toBe(3);
    expect(parsePosition(' 1 ', 5)).toBe(1);
    expect(parsePosition('0', 5)).toBe(1);
    expect(parsePosition('99', 5)).toBe(5);
  });

  it('parsePosition 对空值、非数字和空列表返回 null', () => {
    expect(parsePosition('', 5)).toBeNull();
    expect(parsePosition('abc', 5)).toBeNull();
    expect(parsePosition('2', 0)).toBeNull();
  });
});
