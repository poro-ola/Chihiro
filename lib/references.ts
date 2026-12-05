import type { BoardItem, Contact, ItemType } from './types';

export type ReferenceGroup = 'contact' | 'item';
export type ReferenceKind = ReferenceGroup | ItemType;
export const referenceNames = { contact: '联系人', item: '资料', note: '笔记', bookmark: '链接', request: 'cURL' };

// Older Markdown stored every card as "item". Board-generated IDs carry its type.
export function referenceKind(target: ReferenceKind, id: string): ReferenceKind {
  if (target !== 'item') return target;
  const prefix = id.split('-', 1)[0];
  return prefix === 'note' || prefix === 'request' || prefix === 'bookmark' ? prefix : 'item';
}

export interface ReferenceOption {
  id: string;
  group: ReferenceGroup;
  kind: ReferenceKind;
  label: string;
  detail: string;
}
export type ReferencePreview = { id: string; kind: 'note' | 'request'; label: string; content: string };
export const REFERENCE_SEARCH = 'chihiro:reference:search';
export const REFERENCE_OPEN = 'chihiro:reference:open';

export type ReferenceMessage =
  | { type: typeof REFERENCE_SEARCH; group: ReferenceGroup; query: string }
  | { type: typeof REFERENCE_OPEN; group: ReferenceGroup; id: string };

export async function sendReference<T>(message: ReferenceMessage): Promise<T> {
  const response = await browser.runtime.sendMessage(message);
  if (!response?.ok) throw new Error(response?.error || '无法读取引用');
  return response.data;
}

export function mentionAtCursor(prefix: string) {
  // Permit mentions immediately after Chinese prose, but keep email addresses literal.
  return /(?:^|[^a-zA-Z0-9_.+@-])@([^@\s\n]{0,100})$/u.exec(prefix)?.[1];
}

export function referenceMarkdown(kind: ReferenceKind, id: string, label: string) {
  return '[@' + label.replace(/([\\[\]])/g, '\\$1').replace(/[\r\n]+/g, ' ') + '](chihiro:' + kind + '/' + encodeURIComponent(id) + ')';
}

export function itemLabel(item: BoardItem) {
  if (item.type !== 'note') return item.title;
  return item.content.trim().split('\n')[0]?.replace(/^#{1,6}\s+/, '').slice(0, 100) || '空白记事';
}

export function contactOptions(contacts: Contact[], query: string): ReferenceOption[] {
  return contacts.filter((c) => [c.nickname, c.email, c.note].join(' ').toLowerCase().includes(query))
    .map((c) => ({ group: 'contact', kind: 'contact', id: c.id, label: c.nickname, detail: c.email || c.note }));
}

export function itemOptions(items: BoardItem[], query: string, paths: Map<string, string>): ReferenceOption[] {
  const options: ReferenceOption[] = [];
  for (const item of items) {
    const label = itemLabel(item);
    const path = paths.get(item.collectionId) || '';
    const body = item.type === 'note' ? item.content : item.type === 'request' ? item.command : item.url + ' ' + (item.note || '');
    if (![label, path, body].join(' ').toLowerCase().includes(query)) continue;
    options.push({ group: 'item', kind: item.type, id: item.id, label, detail: [referenceNames[item.type], path, item.archivedAt && '已归档'].filter(Boolean).join(' · ') });
  }
  return options;
}
