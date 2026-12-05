import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { BookUser, Files, Search } from 'lucide-react';
import { REFERENCE_SEARCH, sendReference, type ReferenceGroup, type ReferenceOption } from '../lib/references';

export function ReferencePicker({ anchor, onPick, onDismiss }: {
  anchor: { left: number; top: number; bottom: number };
  onPick: (option: ReferenceOption) => void;
  onDismiss: (restoreFocus: boolean) => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [group, setGroup] = useState<ReferenceGroup>('contact');
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const [response, setResponse] = useState<{ group: ReferenceGroup; query: string; rows: ReferenceOption[]; error?: string }>();
  const current = response?.query === query && response.group === group ? response : undefined;
  const rows = current?.rows;

  useLayoutEffect(() => {
    const element = panel.current!;
    element.showPopover();
    const width = element.offsetWidth;
    element.style.left = Math.max(8, Math.min(anchor.left, innerWidth - width - 8)) + 'px';
    if (innerHeight - anchor.bottom < 280 && anchor.top > innerHeight / 2) {
      element.style.bottom = Math.max(8, innerHeight - anchor.top + 4) + 'px';
    } else {
      element.style.top = Math.max(8, Math.min(anchor.bottom + 4, innerHeight - 180)) + 'px';
    }
    input.current?.focus({ preventScroll: true });
  }, [anchor]);
  useEffect(() => {
    let active = true;
    sendReference<ReferenceOption[]>({ type: REFERENCE_SEARCH, group, query })
      .then((rows) => { if (active) setResponse({ group, query, rows }); })
      .catch((error) => { if (active) setResponse({ group, query, rows: [], error: error.message }); });
    return () => { active = false; };
  }, [group, query]);
  useEffect(() => {
    panel.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [index, current]);

  const switchGroup = (next: ReferenceGroup) => {
    setGroup(next);
    setIndex(0);
    input.current?.focus();
  };
  return <div ref={panel} className="reference-picker" popover="auto" role="dialog" aria-label="插入引用"
    onToggle={(event) => { if (event.newState === 'closed') onDismiss(false); }}
    onKeyDown={(event) => {
      event.stopPropagation();
      if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
      if (event.key === 'Tab') { event.preventDefault(); switchGroup(group === 'contact' ? 'item' : 'contact'); }
      if (event.key === 'Escape') { event.preventDefault(); onDismiss(true); }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (rows?.length) setIndex((index + (event.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length);
      }
      if (event.key === 'Enter') { event.preventDefault(); if (rows?.[index]) onPick(rows[index]); }
    }}>
    <div className="reference-tabs">
      <button type="button" aria-pressed={group === 'contact'} onClick={() => switchGroup('contact')}><BookUser size={14} />通讯录</button>
      <button type="button" aria-pressed={group === 'item'} onClick={() => switchGroup('item')}><Files size={14} />资料</button>
    </div>
    <label className="reference-search"><Search size={15} /><input ref={input} role="combobox" aria-autocomplete="list" aria-expanded="true"
      aria-controls={listId} aria-activedescendant={rows?.[index] ? listId + '-' + index : undefined}
      aria-label={group === 'contact' ? '搜索联系人' : '搜索资料'} placeholder={group === 'contact' ? '搜索花名、邮箱或备注' : '搜索标题、正文或集合'}
      value={query} onChange={(event) => { setQuery(event.target.value); setIndex(0); }} /></label>
    <div id={listId} role="listbox" aria-label="引用候选" className="reference-results">
      {rows?.map((row, i) => <button type="button" role="option" tabIndex={-1} id={listId + '-' + i} key={row.id}
        aria-selected={i === index} onMouseDown={(event) => event.preventDefault()} onClick={() => onPick(row)}>
        <span className="reference-option-icon" data-reference-kind={row.kind} aria-hidden="true"><span className="reference-icon" /></span>
        <span className="reference-option-copy"><strong>{row.label}</strong><small>{row.detail}</small></span>
      </button>)}
    </div>
    {!rows?.length && <p role="status">{current?.error || (!current ? '正在搜索…' : group === 'contact' ? '没有匹配的联系人' : '没有匹配的资料')}</p>}
  </div>;
}
