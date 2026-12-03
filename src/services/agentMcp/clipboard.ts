import { getMcpInvoke, isDesktopRuntime } from './runtime';

/** Best-effort clipboard write: native Tauri first, then Web APIs. */
export async function writeTextToClipboard(text: string): Promise<void> {
  if (!text) {
    throw new Error('clipboard_write_failed');
  }

  if (isDesktopRuntime()) {
    const invoke = getMcpInvoke();
    if (invoke) {
      try {
        await invoke('clipboard_write_text', { text });
        return;
      } catch {
        /* fall through to browser APIs */
      }
    }
  }

  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    /* fall through */
  }

  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.left = '-9999px';
  ta.style.top = '0';
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  const ok = document.execCommand('copy');
  document.body.removeChild(ta);
  if (!ok) {
    throw new Error('clipboard_write_failed');
  }
}
