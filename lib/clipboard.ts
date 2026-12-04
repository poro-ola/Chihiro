export async function copyText(text: string, button: HTMLButtonElement) {
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return; }
  } catch { /* HTTP pages and some clipboard policies need the user-gesture fallback. */ }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.readOnly = true;
  textarea.style.cssText = 'position:fixed;left:-10000px;top:0';
  const root = button.getRootNode();
  const container = button.closest('dialog, [popover]') ?? (root instanceof ShadowRoot ? root : document.body);
  container.append(textarea);
  try {
    textarea.select();
    if (!document.execCommand('copy')) throw new Error('复制失败');
  } finally { textarea.remove(); button.focus({ preventScroll: true }); }
}
