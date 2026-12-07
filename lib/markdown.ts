import { Extension, nodeInputRule, type Command } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import { isInTable, selectedRect } from '@tiptap/pm/tables';
import StarterKit from '@tiptap/starter-kit';
import { Markdown, type MarkdownManager } from '@tiptap/markdown';
import { TableKit } from '@tiptap/extension-table';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Placeholder from '@tiptap/extension-placeholder';
import Image from '@tiptap/extension-image';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { common, createLowlight } from 'lowlight';
import Paragraph from '@tiptap/extension-paragraph';
import { CurlRequest } from './curl-request';
import { FlowchartPreview } from './flowchart-preview';
import { MarkdownReference } from './markdown-reference';

const lowlight = createLowlight(common);

export const insertMarkdownRowBefore: Command = ({ state, tr, commands, dispatch }) => {
  if (!isInTable(state)) return false;
  const { top, tableStart, table } = selectedRect(state);
  if (!commands.addRowBefore()) return false;
  if (!dispatch || top !== 0) return true;

  // Markdown needs the header on the first row, including after a prepend.
  const firstRow = tr.doc.nodeAt(tableStart)!;
  firstRow.forEach((cell, offset) => {
    tr.setNodeMarkup(tableStart + 1 + offset, state.schema.nodes.tableHeader, cell.attrs);
  });
  table.firstChild!.forEach((cell, offset) => {
    if (cell.type === state.schema.nodes.tableHeader) {
      tr.setNodeMarkup(tableStart + firstRow.nodeSize + 1 + offset, state.schema.nodes.tableCell, cell.attrs);
    }
  });
  return true;
};

export const CODE_LANGUAGES = [
  ['plaintext', '纯文本'], ['javascript', 'JavaScript'], ['typescript', 'TypeScript'],
  ['json', 'JSON'], ['html', 'HTML'], ['css', 'CSS'], ['bash', 'Shell'], ['python', 'Python'],
  ['go', 'Go'], ['java', 'Java'], ['c', 'C'], ['cpp', 'C++'], ['sql', 'SQL'],
  ['yaml', 'YAML'], ['markdown', 'Markdown'], ['mermaid', 'Mermaid 流程图'], ['diff', 'Diff'],
] as const;

const MarkdownCodeBlock = CodeBlockLowlight.extend({
  renderMarkdown(node, helpers) {
    const content = helpers.renderChildren(node.content || []);
    let fenceLength = 3;
    for (const match of content.matchAll(/`+/g)) fenceLength = Math.max(fenceLength, match[0].length + 1);
    const fence = '`'.repeat(fenceLength);
    return `${fence}${node.attrs?.language || ''}\n${content}\n${fence}`;
  },
});

// Older saves used a standalone entity for an empty paragraph. A later edit
// could escape its ampersand a second time.
const emptyParagraphMarker = /^(?:&nbsp;|&amp;nbsp;|\u00a0)$/;

const MarkdownParagraph = Paragraph.extend({
  parseMarkdown(token, helpers) {
    if (emptyParagraphMarker.test(token.text ?? '')) {
      return helpers.createNode('paragraph', undefined, []);
    }
    // Keep standalone images inside paragraphs as required by the inline image schema.
    return helpers.createNode('paragraph', undefined, helpers.parseInline(token.tokens || []));
  },
  renderMarkdown(node, helpers) {
    // The document renderer already joins paragraphs with two newlines.
    return helpers.renderChildren(node.content || []);
  },
});

export function cleanLegacyBlankLines(source: string, manager: MarkdownManager): string {
  if (!/^(?:&nbsp;|&amp;nbsp;|\u00a0)\r?$/m.test(source)) return source;
  const lines = source.split('\n');
  let line = 0;
  for (const token of manager.instance.lexer(source)) {
    if (token.type === 'paragraph' && emptyParagraphMarker.test(token.text)) {
      if (lines[line] === token.text) lines[line] = '';
      else if (lines[line] === token.text + '\r') lines[line] = '\r';
    }
    line += token.raw.split('\n').length - 1;
  }
  return lines.join('\n');
}

// Marked tolerates an unfinished URL such as "a_(1". While typing, wait for
// the matching destination parenthesis instead of creating an image too early.
function hasClosedImageDestination(source: string): boolean {
  let index = 2;
  let brackets = 1;
  for (; index < source.length && brackets; index++) {
    if (source[index] === '\\') index++;
    else if (source[index] === '[') brackets++;
    else if (source[index] === ']') brackets--;
  }
  if (source[index] === '\\') index++; // clipboard's escaped opening parenthesis
  if (source[index] !== '(') return false;
  let parentheses = 1;
  let quote = '';
  let angle = false;
  for (index++; index < source.length; index++) {
    const char = source[index];
    if (char === '\\') { index++; continue; }
    if (quote) { if (char === quote) quote = ''; continue; }
    if (angle) { if (char === '>') angle = false; continue; }
    if ((char === '"' || char === "'") && /\s/.test(source[index - 1] || '')) { quote = char; continue; }
    if (char === '<') { angle = true; continue; }
    if (char === '(') parentheses++;
    if (char === ')' && --parentheses === 0) return index === source.length - 1;
  }
  return false;
}

export function findMarkdownImageInput(text: string, manager: MarkdownManager) {
  if (!text.endsWith(')')) return null;
  const marked = manager.instance;
  const image = marked.Lexer.lexInline(text, marked.defaults).at(-1);
  if (image?.type !== 'image' || !image.href || image.href.startsWith('[') || !hasClosedImageDestination(image.raw)) return null;
  return {
    index: text.length - image.raw.length, text: image.raw,
    data: { src: image.href, alt: image.text, title: image.title },
  };
}

const MarkdownImage = Image.extend({
  // Some clipboard producers turn the destination into another Markdown link,
  // e.g. ![alt]\([https://example.com/a.png](https://example.com/a.png)).
  // An inline tokenizer repairs only that form, leaving code and escapes intact.
  markdownTokenizer: {
    name: 'linkedImageDestination',
    level: 'inline',
    start: '![',
    tokenize(source, _tokens, helpers) {
      const prefix = /^!\[((?:\\.|[^\]\\\n])*)\]\\?\(\[/u.exec(source);
      if (!prefix) return undefined;
      const destination = source.slice(prefix[0].length - 1);
      const [link] = helpers.inlineTokens(destination);
      if (link?.type !== 'link' || !link.raw || !/^https?:\/\//i.test(link.href || '') || destination[link.raw.length] !== ')') return undefined;
      return {
        type: 'image', raw: source.slice(0, prefix[0].length - 1 + link.raw.length + 1),
        href: link.href, title: link.title, text: (prefix[1] || '').replace(/\\([\\[\]])/g, '$1'),
      };
    },
  },
  addInputRules() {
    return [nodeInputRule({
      type: this.type,
      find: (text) => this.editor.markdown ? findMarkdownImageInput(text, this.editor.markdown) : null,
      getAttributes: (match) => match.data || {},
    })];
  },
});

/** Prefer Markdown text over a clipboard's HTML fallback only when it has syntax. */
export function hasMarkdownSyntax(source: string, manager: MarkdownManager): boolean {
  const syntax = new Set(['heading', 'hr', 'list', 'taskList', 'blockquote', 'code', 'table', 'image', 'strong', 'em', 'del', 'codespan', 'br', 'link']);
  const containsSyntax = (tokens: ReturnType<MarkdownManager['instance']['lexer']>[number][]): boolean => tokens.some((token) =>
    syntax.has(token.type) || ('tokens' in token && Array.isArray(token.tokens) && containsSyntax(token.tokens)),
  );
  return containsSyntax(manager.instance.lexer(source));
}

/** Shared schema: custom nodes must provide Markdown parsing AND serialization. */
export function createMarkdownExtensions(maxLength = Infinity, placeholder = '写下一条想法、结论或待办…') {
  return [
    StarterKit.configure({
      underline: false,
      codeBlock: false,
      paragraph: false,
      link: { openOnClick: false, HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' } },
    }),
    MarkdownParagraph,
    MarkdownReference,
    CurlRequest,
    FlowchartPreview,
    MarkdownCodeBlock.configure({ lowlight, defaultLanguage: 'plaintext' }),
    MarkdownImage.configure({ inline: true, allowBase64: true, HTMLAttributes: { loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' } }),
    TableKit.configure({ table: { resizable: false } }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Placeholder.configure({ placeholder }),
    Markdown.configure({ markedOptions: { gfm: true } }),
    Extension.create({
      name: 'markdownLengthLimit',
      addProseMirrorPlugins() {
        if (!Number.isFinite(maxLength)) return [];
        const editor = this.editor;
        return [new Plugin({
          filterTransaction(transaction, state) {
            if (!transaction.docChanged || transaction.getMeta('markdownSource')) return true;
            const nextLength = editor.markdown?.serialize(transaction.doc.toJSON()).length ?? 0;
            const previousLength = editor.markdown?.serialize(state.doc.toJSON()).length ?? 0;
            return nextLength <= maxLength || nextLength <= previousLength;
          },
        })];
      },
    }),
  ];
}
