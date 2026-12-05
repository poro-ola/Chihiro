import { Node } from '@tiptap/core';
import { referenceKind, referenceMarkdown, referenceNames, type ReferenceKind } from './references';

export const MarkdownReference = Node.create({
  name: 'workspaceReference',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes() {
    return { kind: { default: 'item' }, id: { default: '' }, label: { default: '' } };
  },
  parseHTML() {
    return [{ tag: 'span[data-reference-id]', getAttrs: (el) => ({
      id: el.dataset.referenceId, kind: referenceKind((el.dataset.referenceKind || el.dataset.referenceGroup || 'item') as ReferenceKind, el.dataset.referenceId || ''),
      label: el.textContent?.replace(/^@/, ''),
    }) }];
  },
  renderHTML({ node }) {
    const kind: ReferenceKind = node.attrs.kind;
    const description = referenceNames[kind] + ' · ' + node.attrs.label;
    return ['span', { class: 'markdown-reference', role: 'button', tabindex: '0', title: description,
      'aria-description': referenceNames[kind], 'data-reference-id': node.attrs.id, 'data-reference-kind': kind,
      'data-reference-group': kind === 'contact' ? 'contact' : 'item' },
      ['span', { class: 'reference-icon', 'aria-hidden': 'true' }], ['span', {}, '@' + node.attrs.label]];
  },
  renderText({ node }) { return '@' + node.attrs.label; },
  markdownTokenizer: {
    name: 'workspaceReference',
    level: 'inline',
    start: '[@',
    tokenize(source) {
      const match = /^\[@((?:\\.|[^\]\\\n])+)\]\(chihiro:(contact|item|note|bookmark|request)\/([A-Za-z0-9_%.-]+)\)/u.exec(source);
      if (!match) return;
      try {
        const id = decodeURIComponent(match[3]!);
        return { type: 'workspaceReference', raw: match[0], label: match[1]!.replace(/\\([\\[\]])/g, '$1'),
          kind: referenceKind(match[2] as ReferenceKind, id), id };
      } catch { return; }
    },
  },
  parseMarkdown(token, helpers) {
    return helpers.createNode(this.name, { id: token.id, label: token.label, kind: token.kind });
  },
  renderMarkdown(node) { return referenceMarkdown(node.attrs!.kind, node.attrs!.id, node.attrs!.label); },
});
