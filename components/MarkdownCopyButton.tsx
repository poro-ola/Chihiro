import { useEffect, useState } from 'react';
import { Check, Copy, CircleAlert } from 'lucide-react';
import { copyText } from '../lib/clipboard';

export function MarkdownCopyButton({ label, getText, iconOnly = false }: {
  label: string;
  getText: () => string;
  iconOnly?: boolean;
}) {
  const [status, setStatus] = useState('');
  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => setStatus(''), 1800);
    return () => window.clearTimeout(timer);
  }, [status]);
  const Icon = status === '已复制' ? Check : status ? CircleAlert : Copy;
  return (
    <button type="button" className={iconOnly ? 'markdown-link-preview__action' : undefined}
      aria-label={status || label} title={status || label}
      onMouseDown={event => event.preventDefault()} onClick={async event => {
        try {
          await copyText(getText(), event.currentTarget);
          setStatus('已复制');
        } catch { setStatus('复制失败，请重试'); }
      }}>
      {iconOnly ? <Icon size={15} aria-hidden="true" /> : status || label}
    </button>
  );
}
