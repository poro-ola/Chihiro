import { expect, test } from 'bun:test';
import { branchIds, buildItemForest } from '../lib/item-hierarchy';

const card = (id, order, parentId, collectionId = 'inbox') => ({ id, order, parentId, collectionId });

test('legacy cards, missing parents and cross-collection links remain visible in board order', () => {
  const items = [
    card('three', 3, 'gone'), card('one', 1), card('two', 2, 'foreign'),
    card('child', 0, 'two'), card('foreign', 4, undefined, 'other'),
  ];
  const { children } = buildItemForest(items);
  expect(children.get(undefined).map((item) => item.id)).toEqual(['one', 'two', 'three', 'foreign']);
  expect([...branchIds(children, 'two')]).toEqual(['two', 'child']);
});

test('merged cycles and self-links yield the same forest on every device', () => {
  const items = [card('leaf', 0, 'c'), card('c', 1, 'b'), card('b', 2, 'a'), card('a', 3, 'c'), card('self', 4, 'self')];
  for (const rows of [items, [...items].reverse()]) {
    const { parents, children } = buildItemForest(rows);
    expect(children.get(undefined).map((item) => item.id)).toEqual(['a', 'self']);
    expect([...branchIds(children, 'a')]).toEqual(['a', 'b', 'c', 'leaf']);
    expect(parents.get('leaf')).toBe('c');
  }
  expect(items[3].parentId).toBe('c');
});
