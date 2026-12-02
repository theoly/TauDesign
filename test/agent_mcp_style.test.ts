import { describe, expect, test } from 'bun:test';
import {
  applyTokenPatchToDesignSystem,
  sanitizeOverrideDeclarations,
} from '../src/services/agentMcp/styleWriteCore';
import { neutralModernTheme } from '../src/utils/themePresets';

describe('agent MCP style write core', () => {
  test('sanitizes spacing and rejects literal colors', () => {
    const ok = sanitizeOverrideDeclarations({
      padding: '16',
      margin: 'auto',
      color: 'var(--color-primary)',
    });
    expect(ok).toMatchObject({ ok: true });
    if ('ok' in ok) {
      expect(ok.declarations.padding).toBe('16px');
      expect(ok.declarations.margin).toBe('auto');
    }

    const lint = sanitizeOverrideDeclarations({ color: '#ff0000' });
    expect(lint).toMatchObject({ error: 'lint_fail' });
  });

  test('token patch merges and blocks deviceProfile', () => {
    const base = structuredClone(neutralModernTheme);
    const merged = applyTokenPatchToDesignSystem(base, {
      tokens: { personality: { density: 'compact' } },
    });
    expect(merged).toMatchObject({ ok: true });
    if ('ok' in merged) {
      expect(merged.next.tokens.personality.density).toBe('compact');
      expect(merged.next.tokens.colors.primary).toEqual(base.tokens.colors.primary);
    }

    const blocked = applyTokenPatchToDesignSystem(base, {
      settings: { deviceProfile: 'mobile' },
    });
    expect(blocked).toMatchObject({ error: 'invalid_patch' });
  });
});
