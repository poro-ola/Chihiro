import type { BoardItem } from './types';

// Missing parents become roots. Concurrent syncs can also introduce a cycle:
// cut the same edge on every device, regardless of row order.
export function buildItemForest(items: BoardItem[]) {
  const byId = new Map(items.map((item) => [item.id, item]));
  const parents = new Map<string, string>();
  for (const item of items) {
    if (item.parentId && byId.get(item.parentId)?.collectionId === item.collectionId) {
      parents.set(item.id, item.parentId);
    }
  }

  const visited = new Set<string>();
  for (const item of items) {
    const path = new Set<string>();
    let id: string | undefined = item.id;
    while (id && !visited.has(id)) {
      visited.add(id);
      path.add(id);
      id = parents.get(id);
    }
    if (id && path.has(id)) {
      let root = id;
      let next = parents.get(id)!;
      while (next !== id) {
        if (next < root) root = next;
        next = parents.get(next)!;
      }
      parents.delete(root);
    }
  }

  const children = new Map<string | undefined, BoardItem[]>();
  for (const item of [...items].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))) {
    const parent = parents.get(item.id);
    const siblings = children.get(parent);
    if (siblings) siblings.push(item);
    else children.set(parent, [item]);
  }
  return { parents, children };
}

export function branchIds(children: Map<string | undefined, BoardItem[]>, id: string) {
  const branch = new Set<string>();
  const pending = [id];
  while (pending.length) {
    const next = pending.pop()!;
    branch.add(next);
    for (const child of children.get(next) ?? []) pending.push(child.id);
  }
  return branch;
}
