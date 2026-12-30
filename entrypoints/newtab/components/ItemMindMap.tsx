import { useMemo, useRef, useState, type DragEvent, type MouseEvent } from 'react';
import { Check, Folder, FolderUp, GitBranch, GripVertical, Link2, Pencil, StickyNote, Terminal, Undo2 } from 'lucide-react';
import { branchIds, buildItemForest } from '../../../lib/item-hierarchy';
import { setItemParent } from '../../../lib/db';
import type { BoardItem, Collection } from '../../../lib/types';
import { TestDomainBadge } from './TestDomainBadge';
import './item-mind-map.css';

interface MindMapProps {
  collection: Collection;
  items: BoardItem[];
  highlightedItemId?: string;
  renderEditActions: (item: BoardItem) => React.ReactNode;
  onOpen: (item: BoardItem, event: MouseEvent<HTMLButtonElement>) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

function titleOf(item: BoardItem) {
  return item.type === 'note' ? item.content.trim().split('\n', 1)[0] || '空白记事' : item.title;
}

function Branch({ item, children, renderNode }: {
  item: BoardItem;
  children: Map<string | undefined, BoardItem[]>;
  renderNode: (item: BoardItem) => React.ReactNode;
}) {
  const descendants = children.get(item.id);
  return (
    <li className="map-branch">
      {renderNode(item)}
      {descendants && <ul className="map-children">
        {descendants.map((child) => <Branch key={child.id} item={child} children={children} renderNode={renderNode} />)}
      </ul>}
    </li>
  );
}

export function ItemMindMap({ collection, items, highlightedItemId, renderEditActions, onOpen, onNotify }: MindMapProps) {
  const { children, parents } = useMemo(() => buildItemForest(items), [items]);
  const [editing, setEditing] = useState(false);
  const [source, setSource] = useState<BoardItem>();
  const [hover, setHover] = useState<string | null>();
  const [undo, setUndo] = useState<{ item: BoardItem; previous?: string }>();
  const saving = useRef(false);
  const dragging = useRef(false);
  const blocked = useMemo(() => source ? branchIds(children, source.id) : new Set<string>(), [children, source]);

  const reset = () => {
    dragging.current = false;
    setSource(undefined);
    setHover(undefined);
  };

  const canMove = (id: string | undefined) => Boolean(source && !saving.current &&
    source.parentId !== id && (!id || !blocked.has(id)));

  const save = async (item: BoardItem, parentId: string | undefined, reverting = false) => {
    if (saving.current) return;
    saving.current = true;
    try {
      await setItemParent(item, parentId);
      setUndo(reverting ? undefined : { item: { ...item, parentId }, previous: parents.get(item.id) });
      onNotify(reverting ? '已撤销层级调整' : parentId ? '已更新上级卡片' : '已移至集合顶层');
      requestAnimationFrame(() => document.getElementById(`item-${item.id}`)?.focus());
    } catch (error) {
      onNotify(error instanceof Error ? error.message : '无法调整层级', 'error');
    } finally {
      saving.current = false;
      reset();
    }
  };

  const dropEvents = (id?: string) => ({
    onDragOver(event: DragEvent) {
      if (!dragging.current || !canMove(id)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      setHover(id ?? null);
    },
    onDragLeave(event: DragEvent) {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setHover(undefined);
    },
    onDrop(event: DragEvent) {
      if (!dragging.current || !source || !canMove(id)) return;
      event.preventDefault();
      void save(source, id);
    },
  });

  function renderNode(item: BoardItem) {
    const selected = source?.id === item.id;
    const unavailable = Boolean(source && !selected && !canMove(item.id));
    const Icon = item.type === 'bookmark' ? Link2 : item.type === 'note' ? StickyNote : Terminal;
    const title = titleOf(item);
    const main = (
      <button id={`item-${item.id}`} type="button"
        className={`map-node map-node--${item.type}`}
        data-selected={selected} data-target={hover === item.id} data-muted={unavailable}
        data-highlighted={highlightedItemId === item.id}
        aria-pressed={editing ? selected : undefined} aria-disabled={unavailable}
        title={editing && source && !selected && !unavailable ? `移入「${title}」` : title}
        draggable={editing}
        onDragStart={(event) => {
          if (!editing || saving.current) { event.preventDefault(); return; }
          dragging.current = true;
          setSource(item);
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('application/x-chihiro-item', item.id);
        }}
        onDragEnd={reset}
        {...dropEvents(item.id)}
        onClick={(event) => {
          if (!editing) onOpen(item, event);
          else if (selected) reset();
          else if (!source) setSource(item);
          else if (canMove(item.id)) void save(source, item.id);
        }}
      >
        <span className="map-node__icon"><Icon size={15} /></span>
        <span className="map-node__title">{title}</span>
        {!editing && item.type === 'note' && <Pencil size={14} className="map-note-edit" aria-hidden="true" />}
        {editing && <GripVertical size={13} className="map-grip" />}
        {item.type === 'bookmark' && <TestDomainBadge url={item.url} />}
      </button>
    );
    const actions = editing ? null : renderEditActions(item);
    return (
      <div className="map-card">
        {main}
        {actions && <div className="map-card__actions">{actions}</div>}
      </div>
    );
  }

  return (
    <section className="item-map" aria-label={`${collection.name}脑图`} data-editing={editing}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && editing) {
          event.stopPropagation();
          if (!source) setEditing(false);
          reset();
        }
      }}>
      <div className="map-toolbar">
        <span className="map-status" role="status"><GitBranch size={14} />
          <span>{editing ? source ? `为「${titleOf(source)}」选择上级` : '选择或拖动卡片' : `${children.get(undefined)?.length ?? 0} 个顶层分支`}</span>
        </span>
        {editing && <>
          <button className="icon-button" aria-label="移至顶层" title="移至顶层"
            disabled={!canMove(undefined)} data-target={hover === null}
            {...dropEvents()} onClick={() => source && void save(source, undefined)}><FolderUp size={16} /></button>
          <button className="icon-button" aria-label="撤销层级调整" title="撤销层级调整" disabled={!undo}
            onClick={() => undo && void save(undo.item, undo.previous, true)}><Undo2 size={16} /></button>
        </>}
        <button className="text-action map-edit" aria-pressed={editing}
          onClick={() => { reset(); setEditing(!editing); }}>
          {editing ? <Check size={14} /> : <Pencil size={14} />}{editing ? '完成' : '编辑层级'}
        </button>
      </div>
      <div className="map-viewport" tabIndex={0} aria-label="脑图画布">
        <div className="map-tree">
          <button className="map-root" disabled={!canMove(undefined)} title="集合顶层"
            data-target={hover === null} {...dropEvents()} onClick={() => source && void save(source, undefined)}>
            <Folder size={16} /><span>{collection.name}</span>
          </button>
          <ul className="map-children">
            {(children.get(undefined) ?? []).map((item) => <Branch key={item.id} item={item} children={children} renderNode={renderNode} />)}
          </ul>
        </div>
      </div>
    </section>
  );
}
