import { describe, expect, test } from 'bun:test';
import { writeTextToClipboard } from '../src/services/agentMcp/clipboard';

describe('agent MCP clipboard helper', () => {
  test('falls back to execCommand when clipboard API rejects (non-desktop)', async () => {
    const original = navigator.clipboard;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async () => {
          throw new Error('denied');
        },
      },
    });
    let execCalled = false;
    const originalExec = document.execCommand;
    document.execCommand = ((cmd: string) => {
      if (cmd === 'copy') {
        execCalled = true;
        return true;
      }
      return originalExec.call(document, cmd);
    }) as typeof document.execCommand;

    try {
      await writeTextToClipboard('hello-agent');
      expect(execCalled).toBe(true);
    } finally {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: original });
      document.execCommand = originalExec;
    }
  });

  test('rejects empty text', async () => {
    await expect(writeTextToClipboard('')).rejects.toThrow('clipboard_write_failed');
  });
});
