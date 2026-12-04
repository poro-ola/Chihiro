import { useEffect, useRef, useState } from 'react';
import { liveQuery } from 'dexie';
import { Copy, FileUp, Plus, ShieldCheck, Trash2, X } from 'lucide-react';
import { addAccount, importAccounts, listAccounts, parseAccount, parseAccountFile, removeAccount } from '../../../lib/authenticator';

export function AuthenticatorPanel({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [accounts, setAccounts] = useState<Awaited<ReturnType<typeof listAccounts>>>();
  const [now, setNow] = useState(Date.now);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [input, setInput] = useState('');
  const [removing, setRemoving] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [copyFeedback, setCopyFeedback] = useState<{ id: string; ok: boolean; until: number }>();
  const copyAttempt = useRef(0);
  const feedback = copyFeedback && now < copyFeedback.until ? copyFeedback : undefined;
  const formVisible = adding || accounts?.length === 0;
  const usingLink = /^otpauth:\/\//i.test(input.trim());

  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    const subscription = liveQuery(listAccounts).subscribe({
      next: setAccounts,
      error: () => setError('无法读取验证器账号，请关闭面板后重试。'),
    });
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 500);
    document.addEventListener('visibilitychange', tick);
    return () => {
      modal.close();
      subscription.unsubscribe();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);

  function resetForm() {
    setInput('');
    setName('');
    setError('');
    setAdding(false);
  }

  async function save() {
    setError('');
    setStatus('');
    let otp;
    try {
      otp = parseAccount(input, name);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '请检查账号信息。');
      return;
    }
    setBusy(true);
    try {
      await addAccount(otp);
      resetForm();
      setStatus('账号已添加');
    } catch {
      setError('账号保存失败，请重试。');
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await removeAccount(id);
      setRemoving('');
      setStatus('已从本机移除账号');
    } catch {
      setError('移除失败，请重试。');
    } finally {
      setBusy(false);
    }
  }

  async function importFile(file: File) {
    setBusy(true);
    setStatus('');
    setError('');
    try {
      const text = await file.text();
      let parsed;
      try {
        parsed = parseAccountFile(text);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : '文件格式无效。');
        return;
      }
      const { added, skipped } = await importAccounts(parsed);
      resetForm();
      setRemoving('');
      setStatus(`已导入 ${added} 个账号，跳过 ${skipped} 个重复条目。`);
    } catch {
      setError('导入失败，请重新选择文件后重试。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} className="dialog authenticator" aria-labelledby="authenticator-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onKeyDown={(event) => event.stopPropagation()}>
      <header className="dialog__header">
        <span className="dialog__icon"><ShieldCheck size={20} /></span>
        <div><h2 id="authenticator-title">身份验证器</h2></div>
        <button className="icon-button" title="关闭" aria-label="关闭身份验证器" onClick={onClose}><X size={18} /></button>
      </header>
      <div className="authenticator__body">
        {!accounts && !error && <p className="authenticator__notice">正在读取账号…</p>}
        {accounts && !formVisible && (
          <ul className="authenticator__accounts">
            {accounts.map(({ id, otp }) => (
              <li key={id}>
                <div className="authenticator__row">
                  <div className="authenticator__identity">
                    {otp.issuer && <small>{otp.issuer}</small>}
                    <strong>{otp.label}</strong>
                  </div>
                  <button type="button" className="authenticator__copy" title="复制验证码" aria-label={`复制 ${otp.label} 的验证码`}
                    onClick={async () => {
                      const attempt = ++copyAttempt.current;
                      setError('');
                      setStatus('');
                      setCopyFeedback(undefined);
                      try {
                        await navigator.clipboard.writeText(otp.generate());
                        if (attempt === copyAttempt.current) setCopyFeedback({ id, ok: true, until: Date.now() + 2000 });
                      } catch {
                        if (attempt === copyAttempt.current) setCopyFeedback({ id, ok: false, until: Date.now() + 4000 });
                      }
                    }}>
                    <span className="authenticator__token">
                      <b>{otp.generate({ timestamp: now })}</b>
                      <small role="status" className={feedback?.id === id ? (feedback.ok ? 'copy-success' : 'copy-error') : undefined}>
                        {feedback?.id === id && (feedback.ok ? '已复制' : '复制失败，请手动复制')}
                      </small>
                      {feedback?.id !== id && <small>{Math.ceil(otp.remaining({ timestamp: now }) / 1000)} 秒后刷新</small>}
                    </span>
                    <Copy size={16} aria-hidden="true" />
                  </button>
                  <button className="icon-button" title="移除账号" aria-label={`移除 ${otp.label}`}
                    onClick={() => { setRemoving(id); setStatus(''); }}><Trash2 size={16} /></button>
                </div>
                {removing === id && <div className="authenticator__confirm">
                  <span>移除后，本机将无法为此账号生成验证码。</span>
                  <button className="text-button" disabled={busy} onClick={() => setRemoving('')}>取消</button>
                  <button className="danger-outline-button" disabled={busy} onClick={() => void remove(id)}>确认移除</button>
                </div>}
              </li>
            ))}
          </ul>
        )}
        {formVisible && (
          <form id="authenticator-add-form" onSubmit={(event) => { event.preventDefault(); void save(); }} autoComplete="off">
            <label className="field">
              <span>设置密钥或验证器链接</span>
              <input type="password" required value={input} onChange={(event) => setInput(event.target.value)}
                placeholder="粘贴设置密钥或 otpauth:// 链接" spellCheck={false} autoComplete="off" />
            </label>
            {!usingLink && <label className="field">
              <span>账号名称</span>
              <input required value={name} maxLength={160} onChange={(event) => setName(event.target.value)} placeholder="例如：GitHub 工作账号" />
            </label>}
            <p className="authenticator__hint">密钥仅保存在此浏览器，工作区备份和云同步均不包含密钥。请保留网站提供的恢复码。</p>
          </form>
        )}
      </div>
      <footer className="authenticator__footer">
        {error && <p className="authenticator__notice field-error" role="alert">{error}</p>}
        {status && <p className="authenticator__notice" role="status">{status}</p>}
        <div className="authenticator__actions">
          <input ref={fileInput} type="file" hidden accept=".txt,text/plain" aria-label="选择验证器 TXT 文件"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void importFile(file);
            }} />
          <button type="button" className="secondary-button" disabled={busy || !accounts}
            title="每行一个 otpauth://totp/ 链接" onClick={() => fileInput.current?.click()}>
            <FileUp size={16} /><span>导入 TXT</span>
          </button>
          {formVisible && !!accounts?.length &&
            <button type="button" className="text-button" disabled={busy} onClick={resetForm}>取消</button>}
          {formVisible ? (
            <button type="submit" form="authenticator-add-form" className="primary-button" disabled={busy}>
              <Plus size={16} /><span>添加账号</span>
            </button>
          ) : (
            <button type="button" className="primary-button" disabled={busy || !accounts}
              onClick={() => { setAdding(true); setRemoving(''); setStatus(''); setError(''); }}>
              <Plus size={16} /><span>添加账号</span>
            </button>
          )}
        </div>
      </footer>
    </dialog>
  );
}
