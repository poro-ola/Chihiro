import { useEffect, useRef, useState } from 'react';
import { BookUser, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { deleteContact, saveContact, type ContactInput } from '../../../lib/db';
import type { Contact } from '../../../lib/types';

const emptyContact: ContactInput = { nickname: '', email: '', slackUrl: '', note: '' };

export function ContactsPanel({ contacts, initialContact, onClose }: { contacts: Contact[]; initialContact?: Contact; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<ContactInput | undefined>(initialContact);
  const [editingId, setEditingId] = useState(initialContact?.id);
  const [removing, setRemoving] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { dialog.current?.showModal(); }, []);
  const edit = (contact?: Contact) => {
    setDraft(contact || emptyContact);
    setEditingId(contact?.id);
    setRemoving(undefined);
    setError('');
  };
  const commit = async (operation: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await operation();
      setDraft(undefined);
      setRemoving(undefined);
    } catch (reason) { setError(reason instanceof Error ? reason.message : '保存失败'); }
    finally { setBusy(false); }
  };
  const filtered = contacts.filter((c) => [c.nickname, c.email, c.note].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return <dialog ref={dialog} className="dialog contacts-panel" aria-labelledby="contacts-title"
    onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
    <header className="dialog__header">
      <div className="dialog__icon"><BookUser size={19} /></div>
      <h2 id="contacts-title">{draft ? editingId ? '编辑联系人' : '添加联系人' : '通讯录'}</h2>
      <button type="button" className="icon-button" onClick={onClose} disabled={busy} aria-label="关闭通讯录"><X size={18} /></button>
    </header>
    {draft ? <form onSubmit={(event) => { event.preventDefault(); void commit(() => saveContact(draft, editingId)); }}>
      {([['nickname', '花名', 'text'], ['email', '邮箱', 'email'], ['slackUrl', 'Slack 链接', 'url']] as const).map(([key, label, type]) =>
        <label className="field" key={key}><span>{label}</span>
          <input required={key !== 'email'} type={type} autoFocus={key === 'nickname'} value={draft[key]}
            onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} />
        </label>)}
      <label className="field"><span id="contact-note-label">备注</span><textarea aria-labelledby="contact-note-label" rows={3} value={draft.note} onChange={(event) => setDraft({ ...draft, note: event.target.value })} /></label>
      <footer className="dialog__footer"><div>
        <button type="button" className="secondary-button" disabled={busy} onClick={() => { setDraft(undefined); setError(''); }}>取消</button>
        <button className="primary-button" disabled={busy}>保存联系人</button>
      </div></footer>
    </form> : <>
      <div className="contacts-tools"><label><Search size={15} /><input aria-label="搜索联系人" placeholder="搜索花名、邮箱或备注" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <button type="button" className="primary-button" onClick={() => edit()}><Plus size={15} /> 添加联系人</button></div>
      <div className="contacts-list">
        {filtered.length === 0 && <p>{contacts.length ? '没有匹配的联系人' : '通讯录中还没有联系人'}</p>}
        {filtered.map((c) => <article key={c.id} className="contact-row">
          <span className="contact-avatar" aria-hidden="true">{Array.from(c.nickname)[0]}</span>
          <div className="contact-copy"><strong>{c.nickname}</strong><span>{c.email}</span>{c.note && <small>{c.note}</small>}</div>
          <div className="contact-actions">{removing === c.id ? <>
            <button className="text-action" disabled={busy} onClick={() => void commit(() => deleteContact(c.id))}>确认删除</button>
            <button className="text-action" disabled={busy} onClick={() => setRemoving(undefined)}>取消</button>
          </> : <>
            <button className="icon-button" title="编辑联系人" aria-label={`编辑 ${c.nickname}`} onClick={() => edit(c)}><Pencil size={15} /></button>
            <button className="icon-button" title="删除联系人" aria-label={`删除 ${c.nickname}`} onClick={() => setRemoving(c.id)}><Trash2 size={15} /></button>
          </>}</div>
        </article>)}
      </div>
    </>}
    {error && <p className="dialog-error" role="alert">{error}</p>}
  </dialog>;
}
