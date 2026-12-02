import { useImperativeHandle, type Ref } from 'react';
import { ArrowLeft } from 'lucide-react';
import { AutosaveStatus } from '../../../components/AutosaveStatus';
import { MarkdownEditor } from '../../../components/MarkdownEditor';
import { useAutosave } from '../../../components/useAutosave';
import { updateBookmarkNote, updateNote } from '../../../lib/db';
import type { BookmarkItem, NoteItem } from '../../../lib/types';

interface MarkdownDetailProps {
  item: BookmarkItem | NoteItem;
  collectionName: string;
  transformOrigin: string;
  flushRef: Ref<() => Promise<boolean>>;
  onBack: () => void;
}

export function MarkdownDetail({ item, collectionName, transformOrigin, flushRef, onBack }: MarkdownDetailProps) {
  const isBookmark = item.type === 'bookmark';
  const autosave = useAutosave(isBookmark ? item.note || '' : item.content, (value) =>
    isBookmark ? updateBookmarkNote(item.id, value) : updateNote(item.id, value));
  useImperativeHandle(flushRef, () => autosave.flush, [autosave.flush]);
  return (
    <main className="markdown-detail" aria-labelledby="markdown-detail-title" style={{ transformOrigin }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.stopPropagation();
          onBack();
        }
      }}>
      <header className="markdown-detail__nav">
        <button type="button" className="text-action" onClick={onBack}>
          <ArrowLeft size={16} aria-hidden="true" /> 返回工作台
        </button>
      </header>
      <div className="markdown-detail__scroll">
        <div className="markdown-detail__document">
          <span className="eyebrow">{isBookmark ? '书签备注' : collectionName}</span>
          <h1 id="markdown-detail-title">{isBookmark ? item.title || '未命名书签' : '编辑记事'}</h1>
          <MarkdownEditor value={autosave.value} onChange={autosave.change}
            label={isBookmark ? '书签备注' : '记事内容'} autoFocus />
        </div>
      </div>
      <AutosaveStatus {...autosave} onRetry={autosave.flush} />
    </main>
  );
}
