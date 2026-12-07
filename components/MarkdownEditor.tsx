import { useCallback, useEffect, useRef, useState } from 'react';
import { NodeSelection, type Selection } from '@tiptap/pm/state';
import { CellSelection, findTable } from '@tiptap/pm/tables';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import { Bold, CheckSquare, Code, Code2, FileCode, Printer, ImagePlus, Italic, Link2, List, ListOrdered, Minus, Quote, Strikethrough, Table2, Terminal } from 'lucide-react';
import { exportMarkdown } from '../lib/markdown-export';
import { CODE_LANGUAGES, cleanLegacyBlankLines, createMarkdownExtensions, hasMarkdownSyntax, insertMarkdownRowBefore } from '../lib/markdown';
import { EditorLinkPreview } from './EditorLinkPreview';
import { MarkdownCopyButton } from './MarkdownCopyButton';
import { ReferencePicker } from './ReferencePicker';
import { ReferenceDetail } from './ReferenceDetail';
import { REFERENCE_OPEN, mentionAtCursor, referenceMarkdown, sendReference, type ReferenceOption, type ReferencePreview } from '../lib/references';
import './markdown-editor.css';

interface MarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  maxLength?: number;
  label: string;
  autoFocus?: boolean;
}

function selectedTable(selection: Selection) {
  if (selection instanceof NodeSelection && selection.node.type.name === 'table') return selection.node;
  return findTable(selection.$from)?.node;
}

export function MarkdownEditor({ value, onChange, maxLength, label, autoFocus = false }: MarkdownEditorProps) {
  const [sourceMode, setSourceMode] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState('');
  const [imageOpen, setImageOpen] = useState(false);
  const [imageUrl, setImageUrl] = useState('');
  const [imageAlt, setImageAlt] = useState('');
  const [imageError, setImageError] = useState('');
  const sourceModeRef = useRef(false);
  const sourceInput = useRef<HTMLTextAreaElement>(null);
  const [mention, setMention] = useState<{ from: number; anchor: { left: number; top: number; bottom: number } }>();
  const [preview, setPreview] = useState<ReferencePreview[]>([]);
  const [referenceError, setReferenceError] = useState('');
  const openVersion = useRef(0);
  const lastValue = useRef(value);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const editor = useEditor({
    extensions: createMarkdownExtensions(maxLength),
    content: value,
    contentType: 'markdown',
    autofocus: autoFocus ? 'end' : false,
    injectCSS: false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: { class: 'markdown-document', role: 'textbox', 'aria-label': label, 'aria-multiline': 'true' },
      handleTextInput(view, from, to, text) {
        if (text !== '@' || view.composing || from !== to) return false;
        const pos = view.state.doc.resolve(from);
        if (pos.parent.type.spec.code || pos.marks().some((mark) => mark.type.name === 'code' || mark.type.name === 'link')) return false;
        if (mentionAtCursor(pos.parent.textBetween(0, pos.parentOffset, '\n', '\n') + '@') !== '') return false;
        const anchor = view.coordsAtPos(from);
        view.dispatch(view.state.tr.insertText('@', from, to));
        setReferenceError('');
        setMention({ from, anchor });
        return true;
      },
      handleDOMEvents: {
        copy(view, event): boolean {
          const selection = view.state.selection;
          const wholeTable = selection instanceof NodeSelection || (
            selection instanceof CellSelection && selection.isRowSelection() && selection.isColSelection()
          );
          if (!wholeTable || !event.clipboardData || !editor?.markdown) return false;
          const table = selection instanceof NodeSelection ? selection.node : selectedTable(selection);
          if (table?.type.name !== 'table') return false;
          const markdown = editor.markdown.serialize(table.toJSON()).trim();
          event.clipboardData.setData('text/plain', markdown);
          event.clipboardData.setData('text/markdown', markdown);
          event.preventDefault();
          return true;
        },
      },
      handlePaste: (view, event): boolean => {
        const markdown = event.clipboardData?.getData('text/markdown') || event.clipboardData?.getData('text/x-markdown');
        const text = event.clipboardData?.getData('text/plain') || markdown;
        if (!text) return false;
        if (editor?.isActive('codeBlock') || editor?.isActive('code')) {
          view.dispatch(view.state.tr.insertText(text));
          return true;
        }
        if (!editor?.markdown) return false;
        if (!markdown && event.clipboardData?.getData('text/html') && !hasMarkdownSyntax(text, editor.markdown)) return false;
        return editor.commands.insertContent(markdown || text, { contentType: 'markdown' });
      },
    },
    onUpdate: ({ editor: current, transaction }) => {
      // Focus can append a trailing paragraph. Opening a note must not rewrite its source.
      if (sourceModeRef.current || !transaction.docChanged) return;
      const markdown = current.isEmpty ? '' : current.getMarkdown();
      lastValue.current = markdown;
      onChangeRef.current(markdown);
    },
  });

  const active = useEditorState({
    editor,
    selector: ({ editor: current }) => current ? {
      bold: current.isActive('bold'), italic: current.isActive('italic'), strike: current.isActive('strike'),
      headingLevel: Number(current.getAttributes('heading').level) || 0, bullet: current.isActive('bulletList'), ordered: current.isActive('orderedList'),
      task: current.isActive('taskList'), quote: current.isActive('blockquote'), code: current.isActive('codeBlock'),
      link: current.isActive('link'), table: current.isActive('table'),
      inlineCode: current.isActive('code'), codeLanguage: String(current.getAttributes('codeBlock').language || 'plaintext'),
    } : null,
  });

  const syncEditor = useCallback(() => {
    if (!editor || value === lastValue.current) return;
    lastValue.current = value;
    editor.chain().setMeta('markdownSource', true).setContent(value, { contentType: 'markdown', emitUpdate: false }).run();
  }, [editor, value]);

  useEffect(() => {
    if (!sourceMode) syncEditor();
  }, [sourceMode, syncEditor]);

  const insertTable = () => editor?.chain().focus().insertTable({ rows: 3, cols: 2, withHeaderRow: true }).run();

  const toggleSource = () => {
    if (!editor) return;
    const next = !sourceMode;
    if (next && editor.markdown) {
      const source = cleanLegacyBlankLines(value, editor.markdown);
      if (source !== value) onChange(source);
    }
    if (!next) syncEditor();
    sourceModeRef.current = next;
    setSourceMode(next);
    setLinkOpen(false);
    setImageOpen(false);
    editor.setEditable(!next, false);
    editor.commands.setMeta('markdownSource', true);
    if (!next) editor.commands.focus();
  };

  const exportNote = async (format: 'html' | 'pdf') => {
    if (!editor || exporting) return;
    setExporting(true);
    setExportError('');
    try {
      if (sourceMode) syncEditor();
      await exportMarkdown(editor.view.dom, label, format);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : '导出失败，请重试。');
    } finally {
      setExporting(false);
    }
  };

  const pickReference = (option: ReferenceOption) => {
    if (!mention || !editor) return;
    const from = mention.from;
    const text = referenceMarkdown(option.kind, option.id, option.label);
    if (sourceMode) {
      if (value[from] !== '@') { setMention(undefined); return; }
      const next = value.slice(0, from) + text + value.slice(from + 1);
      if (maxLength !== undefined && next.length > maxLength) {
        setReferenceError('插入引用后超出字数限制');
      } else {
        onChange(next);
        requestAnimationFrame(() => { sourceInput.current?.focus(); sourceInput.current?.setSelectionRange(from + text.length, from + text.length); });
      }
    } else if (from < editor.state.doc.content.size && editor.state.doc.textBetween(from, from + 1) === '@') {
      const node = editor.schema.nodes.workspaceReference!.create({ id: option.id, kind: option.kind, label: option.label });
      const tr = editor.state.tr.replaceWith(from, from + 1, node);
      if (maxLength !== undefined && (editor.markdown?.serialize(tr.doc.toJSON()).length || 0) > maxLength) {
        setReferenceError('插入引用后超出字数限制');
      } else editor.view.dispatch(tr);
      editor.commands.focus();
    }
    setMention(undefined);
  };

  const openReference = async (target: HTMLElement) => {
    const group = target.dataset.referenceGroup;
    const id = target.dataset.referenceId;
    if (!id || (group !== 'contact' && group !== 'item')) return;
    const version = ++openVersion.current;
    setReferenceError('');
    try {
      const result = await sendReference<ReferencePreview | null>({ type: REFERENCE_OPEN, group, id });
      if (result && version === openVersion.current) setPreview((entries) => {
        const previous = entries.findIndex((entry) => entry.id === result.id);
        return [...(previous < 0 ? entries : entries.slice(0, previous)), result];
      });
    } catch (reason) {
      if (version === openVersion.current) setReferenceError(reason instanceof Error ? reason.message : '无法打开引用');
    }
  };

  return (
    <div className="markdown-editor" data-source={sourceMode || undefined}
      onClickCapture={(event) => {
        const target = (event.target as Element).closest<HTMLElement>('.markdown-reference');
        if (target) { event.preventDefault(); event.stopPropagation(); void openReference(target); }
      }}
      onKeyDownCapture={(event) => {
        const target = event.target as HTMLElement;
        if (target.matches('.markdown-reference') && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault(); event.stopPropagation(); void openReference(target);
        }
      }}>
      <div className="markdown-editor__header">
        <div className="markdown-editor__toolbar" role="toolbar" aria-label={`${label}格式工具`}>
          {!sourceMode && editor && (
            <div className="markdown-editor__formats">
              <select className="markdown-editor__select" aria-label="段落与标题" value={active?.headingLevel || 0}
                onChange={(event) => {
                  const level = Number(event.target.value);
                  if (level) editor.chain().focus().setHeading({ level: level as 1 | 2 | 3 | 4 | 5 | 6 }).run();
                  else editor.chain().focus().setParagraph().run();
                }}>
                <option value={0}>正文</option>
                {[1, 2, 3, 4, 5, 6].map((level) => <option key={level} value={level}>标题 {level}</option>)}
              </select>
              {[
                { label: '粗体', icon: Bold, active: active?.bold, run: () => editor.chain().focus().toggleBold().run() },
                { label: '斜体', icon: Italic, active: active?.italic, run: () => editor.chain().focus().toggleItalic().run() },
                { label: '删除线', icon: Strikethrough, active: active?.strike, run: () => editor.chain().focus().toggleStrike().run() },
                { label: '无序列表', icon: List, active: active?.bullet, run: () => editor.chain().focus().toggleBulletList().run() },
                { label: '有序列表', icon: ListOrdered, active: active?.ordered, run: () => editor.chain().focus().toggleOrderedList().run() },
                { label: '任务清单', icon: CheckSquare, active: active?.task, run: () => editor.chain().focus().toggleTaskList().run() },
                { label: '引用', icon: Quote, active: active?.quote, run: () => editor.chain().focus().toggleBlockquote().run() },
                { label: '行内代码', icon: Code, active: active?.inlineCode, run: () => editor.chain().focus().toggleCode().run() },
                { label: '代码块', icon: Code2, active: active?.code, run: () => editor.chain().focus().toggleCodeBlock().run() },
                { label: '链接', icon: Link2, active: active?.link, run: () => {
                  setImageOpen(false);
                  setLinkUrl(editor.getAttributes('link').href || '');
                  setLinkError('');
                  setLinkOpen((current) => !current);
                } },
                { label: '插入图片', icon: ImagePlus, active: imageOpen, run: () => {
                  setLinkOpen(false);
                  setImageError('');
                  setImageOpen((current) => !current);
                } },
                { label: '分割线', icon: Minus, active: false, run: () => editor.chain().focus().setHorizontalRule().run() },
                { label: '插入表格', icon: Table2, active: active?.table, run: insertTable },
                { label: '插入请求', icon: Terminal, active: false, run: () => editor.chain().focus().insertContent({ type: 'curlRequest', attrs: { command: '' } }).run() },
              ].map(({ label: title, icon: Icon, active: pressed, run }) => (
                <button key={title} type="button" aria-label={title} title={title === '行内代码' ? '行内代码 · ⌘/Ctrl + E' : title} aria-pressed={Boolean(pressed)}
                  onMouseDown={(event) => event.preventDefault()} onClick={run}><Icon size={15} /></button>
              ))}
            </div>
          )}
          <button className="markdown-editor__mode" type="button" aria-pressed={sourceMode} onClick={toggleSource}>
            {sourceMode ? '返回编辑' : 'Markdown 源码'}
          </button>
          <button type="button" title="导出 HTML" aria-label="导出 HTML" disabled={!editor || exporting} onClick={() => void exportNote('html')}><FileCode size={15} /></button>
          <button type="button" title="导出 PDF" aria-label="导出 PDF" disabled={!editor || exporting} onClick={() => void exportNote('pdf')}><Printer size={15} /></button>
        </div>
        {exportError && <div role="alert">{exportError}</div>}

        {!sourceMode && editor && (
          <div className="markdown-editor__context">
            {active?.code && (
              <label>代码语言 <select aria-label="代码语言" value={active.codeLanguage}
                onChange={(event) => editor.chain().focus().updateAttributes('codeBlock', { language: event.target.value }).run()}>
                {!CODE_LANGUAGES.some(([language]) => language === active.codeLanguage) && <option value={active.codeLanguage}>{active.codeLanguage}</option>}
                {CODE_LANGUAGES.map(([language, title]) => <option key={language} value={language}>{title}</option>)}
              </select></label>
            )}
            {active?.table && (
              <div className="markdown-editor__table-tools" role="toolbar" aria-label="表格工具">
              <MarkdownCopyButton label="复制表格 Markdown" getText={() => {
                const table = selectedTable(editor.state.selection);
                if (!table || !editor.markdown) throw new Error('未选中表格');
                return editor.markdown.serialize(table.toJSON()).trim();
              }} />
              {[
                { title: '上方插入行', run: () => editor.chain().focus().command(insertMarkdownRowBefore).run() },
                { title: '下方插入行', run: () => editor.chain().focus().addRowAfter().run() },
                { title: '左侧插入列', run: () => editor.chain().focus().addColumnBefore().run() },
                { title: '右侧插入列', run: () => editor.chain().focus().addColumnAfter().run() },
                { title: '删除当前行', run: () => editor.chain().focus().deleteRow().run() },
                { title: '删除当前列', run: () => editor.chain().focus().deleteColumn().run() },
                { title: '删除表格', run: () => editor.chain().focus().deleteTable().run() },
              ].map(({ title, run }) => <button key={title} type="button" onMouseDown={(event) => event.preventDefault()}
                onClick={run}>{title}</button>)}
              </div>
            )}
          </div>
        )}

        {imageOpen && editor && (
          <div className="markdown-editor__link markdown-editor__image" onKeyDown={(event) => {
            if (event.key === 'Enter' && event.target instanceof HTMLInputElement && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.querySelector('button')?.click(); }
            if (event.key === 'Escape') { event.stopPropagation(); setImageOpen(false); editor.commands.focus(); }
          }}>
            <input aria-label="图片地址" placeholder="图片地址 https://…" value={imageUrl} autoFocus
              onChange={(event) => { setImageUrl(event.target.value); setImageError(''); }} />
            <input aria-label="图片说明" placeholder="图片说明（可选）" value={imageAlt} onChange={(event) => setImageAlt(event.target.value)} />
            <button type="button" onClick={() => {
              const src = imageUrl.trim();
              try {
                if (!['http:', 'https:', 'data:'].includes(new URL(src).protocol) || (src.startsWith('data:') && !src.startsWith('data:image/'))) throw new Error();
              } catch { setImageError('请输入有效的图片地址'); return; }
              editor.chain().focus().setImage({ src, alt: imageAlt.trim() }).run();
              setImageOpen(false);
              setImageUrl('');
              setImageAlt('');
            }}>插入</button>
            <button type="button" onClick={() => setImageOpen(false)}>收起</button>
            {imageError && <span role="alert">{imageError}</span>}
          </div>
        )}

        {linkOpen && editor && (
          <div className="markdown-editor__link">
            <input aria-label="链接地址" placeholder="https://…" value={linkUrl} autoFocus
              onChange={(event) => { setLinkUrl(event.target.value); setLinkError(''); }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.parentElement?.querySelector('button')?.click(); }
                if (event.key === 'Escape') { event.stopPropagation(); setLinkOpen(false); editor.commands.focus(); }
              }} />
            <button type="button" onClick={() => {
              const href = linkUrl.trim();
              if (href && !/^(https?:\/\/|mailto:)/i.test(href)) { setLinkError('请输入 http、https 或 mailto 链接'); return; }
              if (href) editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
              else editor.chain().focus().extendMarkRange('link').unsetLink().run();
              setLinkOpen(false);
            }}>应用</button>
            <button type="button" onClick={() => { setLinkOpen(false); editor.commands.focus(); }}>收起</button>
            {linkError && <span role="alert">{linkError}</span>}
          </div>
        )}
      </div>

      {sourceMode && (
        <textarea ref={sourceInput} className="markdown-editor__source" value={value} maxLength={maxLength} aria-label={`${label} Markdown 源码`}
          spellCheck={false} autoFocus onChange={(event) => {
            const input = event.currentTarget;
            onChange(input.value);
            if ((event.nativeEvent as InputEvent).data === '@' && mentionAtCursor(input.value.slice(0, input.selectionStart)) === '') {
              const box = input.getBoundingClientRect();
              setMention({ from: input.selectionStart - 1, anchor: { left: box.left + 12, top: box.top, bottom: box.top + 32 } });
            }
          }} />
      )}
      <EditorLinkPreview editor={editor} sourceMode={sourceMode} maxLength={maxLength}>
        <EditorContent editor={editor} className="markdown-editor__content" />
      </EditorLinkPreview>
      {mention && <ReferencePicker anchor={mention.anchor} onPick={pickReference} onDismiss={(restoreFocus) => {
        setMention(undefined);
        if (restoreFocus) { if (sourceMode) sourceInput.current?.focus(); else editor?.commands.focus(); }
      }} />}
      {preview.length ? <ReferenceDetail entry={preview[preview.length - 1]!} error={referenceError} onClose={() => {
        openVersion.current++;
        setPreview((entries) => entries.slice(0, -1));
        setReferenceError('');
      }} /> : referenceError && <p className="reference-error" role="alert">{referenceError}</p>}
    </div>
  );
}
