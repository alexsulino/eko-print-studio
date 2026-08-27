import type {
  GroupStackAlignment,
  GroupStackLayout,
  GroupStackMode,
} from '@/types/element'

const MODES: readonly GroupStackMode[] = ['none', 'vertical', 'horizontal']
const ALIGNMENTS: readonly GroupStackAlignment[] = ['start', 'center', 'end']

function isMode(value: unknown): value is GroupStackMode {
  return typeof value === 'string' && (MODES as readonly string[]).includes(value)
}

function isAlignment(value: unknown): value is GroupStackAlignment {
  return typeof value === 'string' && (ALIGNMENTS as readonly string[]).includes(value)
}

/**
 * Normalize optional group stack config for capability gates.
 * Invalid / missing → undefined (legacy, inactive). Unknown mode → inactive.
 * Does not invent an active stack from garbage input.
 */
export function normalizeGroupStackLayout(
  stack: GroupStackLayout | null | undefined,
): GroupStackLayout | undefined {
  if (!stack || typeof stack !== 'object') return undefined
  if (!isMode(stack.mode)) return undefined
  if (stack.mode === 'none') return undefined
  if (!isAlignment(stack.alignment)) return undefined
  const rawGap = typeof stack.gap === 'number' && Number.isFinite(stack.gap) ? stack.gap : 0
  return {
    mode: stack.mode,
    gap: Math.max(0, rawGap),
    alignment: stack.alignment,
  }
}

/** True when stack packs siblings (`vertical` | `horizontal`). */
export function isActiveGroupStack(
  stack: GroupStackLayout | null | undefined,
): stack is GroupStackLayout {
  const normalized = normalizeGroupStackLayout(stack)
  return Boolean(normalized && normalized.mode !== 'none')
}
