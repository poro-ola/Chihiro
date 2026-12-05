import { useEffect, useRef } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import { X } from 'lucide-react';
import { createMarkdownExtensions } from '../lib/markdown';
import type { ReferencePreview } from '../lib/references';

export function ReferenceDetail({ entry, onClose, error }: { entry: ReferencePreview; onClose: () => void; error: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const note = entry.kind === 'note';
  const editor = useEditor({
    extensions: createMarkdownExtensions(Infinity, ''),
    content: note ? entry.content : { type: 'doc', content: [{ type: 'curlRequest', attrs: { command: entry.content } }] },
    contentType: note ? 'markdown' : 'json',
    editable: false,
    injectCSS: false,
    editorProps: { attributes: { class: 'markdown-document' } },
  }, [entry]);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className={'reference-detail ' + (note ? 'reference-detail--drawer' : '')} aria-label={note ? '笔记详情' : 'cURL 请求'}
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onMouseDown={(event) => { if (event.target === dialog.current) {
      const box = dialog.current!.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) onClose();
    } }}
    onKeyDown={(event) => {
      if (event.key === 'Escape' && !event.nativeEvent.isComposing) { event.preventDefault(); event.stopPropagation(); onClose(); }
    }}>
    <header><h2>{note ? '笔记详情' : entry.label}</h2><button type="button" aria-label="关闭引用详情" onClick={onClose}><X size={18} /></button></header>
    {error && <p role="alert">{error}</p>}
    {note && !entry.content.trim() ? <p>这条笔记还没有正文。</p> : <EditorContent editor={editor} />}
  </dialog>;
}
