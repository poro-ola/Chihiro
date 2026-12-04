import editorStyles from '../components/markdown-editor.css?inline';
import { waitForFlowcharts } from './flowchart-preview';

async function previewDocument(root: HTMLElement, label: string) {
  await waitForFlowcharts(root);
  const title = root.querySelector('h1')?.textContent?.trim() || label;
  const doc = document.implementation.createHTMLDocument(title);
  doc.documentElement.lang = 'zh-CN';
  const charset = doc.createElement('meta');
  charset.setAttribute('charset', 'utf-8');
  const viewport = doc.createElement('meta');
  viewport.name = 'viewport';
  viewport.content = 'width=device-width, initial-scale=1';
  const policy = doc.createElement('meta');
  policy.httpEquiv = 'Content-Security-Policy';
  policy.content = "default-src 'none'; img-src data: https: http:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'";
  doc.head.prepend(charset, viewport, policy);
  const style = doc.createElement('style');
  style.textContent = editorStyles + `
    * { box-sizing: border-box; }
    body { margin: 0; padding: 0 16px; background: var(--md-paper); }
    main { margin: 0 auto; }
    @page { margin: 12mm; }
    @media print {
      * { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
      body { padding: 0; }
      h1,h2,h3,h4,h5,h6 { break-after: avoid; }
      tr,img,.markdown-flowchart { break-inside: avoid; }
      .markdown-document pre { white-space: pre-wrap; overflow-wrap: anywhere; }
    }`;
  doc.head.append(style);
  const main = doc.createElement('main');
  main.className = 'markdown-editor';
  main.dataset.source = 'true';
  const width = root.getBoundingClientRect().width || root.closest('.markdown-editor')?.getBoundingClientRect().width;
  if (width) main.style.maxWidth = width + 'px';
  const theme = getComputedStyle(root);
  for (const name of ['ink', 'soft', 'line', 'accent', 'tint', 'paper']) {
    const property = '--md-' + name;
    const color = theme.getPropertyValue(property);
    main.style.setProperty(property, color);
    doc.body.style.setProperty(property, color);
  }
  const clone = doc.importNode(root, true);
  clone.className = 'markdown-document';
  clone.removeAttribute('role');
  clone.querySelectorAll('.markdown-flowchart-source, button, .curl-card__actions, .ProseMirror-gapcursor, .ProseMirror-separator, script, iframe').forEach(el => el.remove());
  clone.querySelectorAll('textarea').forEach(field => {
    const pre = doc.createElement('pre');
    pre.textContent = field.value;
    field.replaceWith(pre);
  });
  for (const element of [clone, ...clone.querySelectorAll('*')]) {
    for (const attr of [...element.attributes]) {
      if (/^on/i.test(attr.name) || ['contenteditable', 'tabindex', 'draggable', 'data-placeholder'].includes(attr.name)) element.removeAttribute(attr.name);
    }
    element.classList.remove('ProseMirror-selectednode', 'selectedCell');
  }
  clone.querySelectorAll('input[type="checkbox"]').forEach(el => {
    const checkbox = el as HTMLInputElement;
    checkbox.toggleAttribute('checked', checkbox.checked);
    checkbox.disabled = true;
  });
  for (const image of clone.querySelectorAll('img')) {
    image.loading = 'eager';
    if (image.getAttribute('src')) image.src = new URL(image.getAttribute('src')!, root.baseURI).href;
  }
  for (const link of clone.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    try {
      const url = new URL(link.getAttribute('href')!, root.baseURI);
      if (['https:', 'http:', 'mailto:', 'tel:'].includes(url.protocol)) link.href = url.href;
      else link.removeAttribute('href');
    } catch { link.removeAttribute('href'); }
  }
  main.append(clone);
  doc.body.append(main);
  return doc;
}

export async function exportMarkdown(root: HTMLElement, label: string, format: 'html' | 'pdf') {
  const tab = format === 'pdf' ? window.open('', '_blank') : null;
  if (format === 'pdf' && !tab) throw new Error('请允许打开打印窗口，再导出 PDF。');
  if (tab) tab.opener = null;
  try {
    const doc = await previewDocument(root, label);
    if (tab) {
      const target = tab.document;
      target.replaceChild(target.importNode(doc.documentElement, true), target.documentElement);
      await Promise.allSettled(Array.from(target.images, image => image.decode()));
      await target.fonts.ready;
      tab.addEventListener('afterprint', () => tab.close(), { once: true });
      tab.focus();
      tab.print();
      return;
    }
    const blob = new Blob(['<!doctype html>\n', doc.documentElement.outerHTML], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = doc.title.replace(/[\\/:*?"<>|]/g, '-').slice(0, 100) + '.html';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    tab?.close();
    throw error;
  }
}
