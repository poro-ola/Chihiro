import { Extension } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node } from '@tiptap/pm/model';

const pendingCharts = new WeakMap<Element, Promise<void>>();

export function waitForFlowcharts(root: HTMLElement) {
  return Promise.all(Array.from(root.querySelectorAll('.markdown-flowchart'), chart => pendingCharts.get(chart)));
}

function preview(source: string) {
  const container = document.createElement('div');
  container.className = 'markdown-flowchart';
  container.contentEditable = 'false';
  const ready = new Promise<void>(resolve => window.setTimeout(resolve, 150)).then(async () => {
    if (!container.isConnected) return;
    try {
      const { renderMermaidSVG } = await import('beautiful-mermaid');
      if (!container.isConnected) return;
      const svg = renderMermaidSVG(source, { bg: '#ffffff', fg: '#30352f', font: 'sans-serif' });
      const image = document.createElement('img');
      image.alt = '流程图';
      image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      container.replaceChildren(image);
    } catch {
      container.textContent = '暂时无法预览，请检查流程图语法。';
    }
  });
  pendingCharts.set(container, ready);
  return container;
}

function diagrams(doc: Node) {
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== 'codeBlock') return;
    const language = String(node.attrs.language || '').toLowerCase();
    if (language !== 'mermaid' && language !== 'flowchart') return;
    const source = node.textContent;
    decorations.push(Decoration.node(pos, pos + node.nodeSize, { class: 'markdown-flowchart-source' }));
    decorations.push(Decoration.widget(pos + node.nodeSize, () => preview(source), {
      key: 'flowchart:' + source, side: -1, ignoreSelection: true,
    }));
  });
  return DecorationSet.create(doc, decorations);
}

export const FlowchartPreview = Extension.create({
  name: 'flowchartPreview',
  addProseMirrorPlugins() {
    return [new Plugin<DecorationSet>({
      state: {
        init: (_, state) => diagrams(state.doc),
        apply: (transaction, previous) => transaction.docChanged ? diagrams(transaction.doc) : previous,
      },
      props: { decorations(state) { return this.getState(state); } },
    })];
  },
});
