/**
 * Pure helpers for Phase C MCP style/token writes (no store side-effects).
 */
import {
  formatCssSpacing,
  sanitizeSpacingInput,
} from '../../components/inspector/BoxModelInspector';
import type { DesignSystem } from '../../types/designSystem';

const SPACING_PROPS = new Set([
  'padding',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'margin',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'gap',
  'row-gap',
  'column-gap',
  'top',
  'right',
  'bottom',
  'left',
  'width',
  'height',
  'min-width',
  'max-width',
  'min-height',
  'max-height',
]);

const COLOR_PROPS = /color|background|border.*color|fill|stroke|shadow/i;
const LITERAL_COLOR = /#([a-fA-F0-9]{3,8})\b|rgba?\([^)]+\)|hsla?\([^)]+\)/;

export type StyleWriteResult =
  | {
      ok: true;
      projectId: string;
      label: string;
      screenId?: string;
      nid?: string;
      text?: string;
    }
  | {
      error: string;
      detail?: string;
      reason?: string;
      projectId?: string;
    };

/** Sanitize override declarations; reject literal colors with lint_fail. */
export function sanitizeOverrideDeclarations(
  declarations: Record<string, string>,
):
  | { ok: true; declarations: Record<string, string> }
  | { error: 'lint_fail' | 'invalid_patch'; detail: string } {
  if (!declarations || typeof declarations !== 'object' || Array.isArray(declarations)) {
    return { error: 'invalid_patch', detail: 'declarations must be an object' };
  }
  const next: Record<string, string> = {};
  for (const [rawProp, rawVal] of Object.entries(declarations)) {
    const prop = rawProp.trim().toLowerCase();
    if (!prop || !/^[a-z-]+$/.test(prop)) {
      return { error: 'invalid_patch', detail: `invalid CSS property: ${rawProp}` };
    }
    if (typeof rawVal !== 'string') {
      return { error: 'invalid_patch', detail: `value for ${prop} must be a string` };
    }
    if (rawVal.trim() === '') {
      next[prop] = '';
      continue;
    }
    if (COLOR_PROPS.test(prop) && LITERAL_COLOR.test(rawVal) && !rawVal.includes('var(')) {
      return {
        error: 'lint_fail',
        detail: `literal color in ${prop}: use a Token var(--…) instead of ${rawVal.trim()}`,
      };
    }
    if (SPACING_PROPS.has(prop)) {
      const allowNegative =
        prop.startsWith('margin') || ['top', 'right', 'bottom', 'left'].includes(prop);
      const allowAuto =
        prop === 'margin' ||
        prop.startsWith('margin-') ||
        prop === 'width' ||
        prop === 'height';
      const sanitized = sanitizeSpacingInput(rawVal, allowNegative, allowAuto);
      const formatted = formatCssSpacing(sanitized, allowNegative);
      if (!formatted && sanitized !== 'auto' && !sanitized.startsWith('var(')) {
        return { error: 'invalid_patch', detail: `invalid spacing for ${prop}: ${rawVal}` };
      }
      next[prop] = formatted || sanitized;
    } else {
      next[prop] = rawVal.trim();
    }
  }
  return { ok: true, declarations: next };
}

/** Deep-merge token patch; forbid settings.deviceProfile (D8). */
export function applyTokenPatchToDesignSystem(
  current: DesignSystem,
  patch: unknown,
): { ok: true; next: DesignSystem } | { error: 'invalid_patch'; detail: string } {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return { error: 'invalid_patch', detail: 'patch must be an object' };
  }
  const body = patch as Record<string, unknown>;
  if (
    'deviceProfile' in body ||
    (body.settings &&
      typeof body.settings === 'object' &&
      body.settings !== null &&
      'deviceProfile' in (body.settings as object))
  ) {
    return { error: 'invalid_patch', detail: 'deviceProfile is immutable (D8)' };
  }
  const tokenPatch = (
    body.tokens && typeof body.tokens === 'object' ? body.tokens : body
  ) as Record<string, unknown>;
  try {
    const nextTokens = deepMerge(
      structuredClone(current.tokens) as unknown as Record<string, unknown>,
      tokenPatch,
    );
    const next: DesignSystem = {
      ...current,
      ...(typeof body.name === 'string' ? { name: body.name } : {}),
      tokens: nextTokens as unknown as DesignSystem['tokens'],
    };
    return { ok: true, next };
  } catch (e) {
    return {
      error: 'invalid_patch',
      detail: e instanceof Error ? e.message : 'failed to merge token patch',
    };
  }
}

function deepMerge(
  target: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) {
      delete target[key];
      continue;
    }
    if (
      value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      typeof target[key] === 'object' &&
      target[key] &&
      !Array.isArray(target[key])
    ) {
      deepMerge(target[key] as Record<string, unknown>, value as Record<string, unknown>);
    } else {
      target[key] = value;
    }
  }
  return target;
}
