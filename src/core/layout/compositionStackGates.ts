/**
 * Structural composition stack gates for P0-B capabilities.
 * No projected paint, no moves, no History — read-only classification only.
 */
import type { EkoDocument } from '@/types/document'
import type {
  EkoElement,
  GroupElement,
  GroupStackAlignment,
  GroupStackLayout,
} from '@/types/element'
import type { AlignMode, DistributeMode } from '@/types/interaction'
import { isActiveGroupStack, normalizeGroupStackLayout } from './normalizeGroupStack'

export type CompositionStackMode = 'legacy' | 'stacked' | 'blocked'

/** Explicit element visibility for stack sibling checks (HEAD `visible` boolean). */
function isStructurallyVisible(element: EkoElement): boolean {
  return element.visible !== false
}

function groupHasActiveStack(group: GroupElement): boolean {
  return isActiveGroupStack(normalizeGroupStackLayout(group.properties.stack))
}

/** Operand itself is a stacking group, or any ancestor group packs siblings. */
export function operandHasActiveStackContext(document: EkoDocument, elementId: string): boolean {
  const byId = new Map(document.elements.map((el) => [el.id, el]))
  const el = byId.get(elementId)
  if (!el) return false
  if (el.type === 'group' && groupHasActiveStack(el)) return true
  let current: EkoElement | undefined = el
  while (current?.parentId) {
    const parent = byId.get(current.parentId)
    if (!parent) break
    if (parent.type === 'group' && groupHasActiveStack(parent)) return true
    current = parent
  }
  return false
}

/**
 * All stacked, all legacy, or mixed (blocked).
 * Name kept for capability parity; does not run paint projection.
 */
export function resolveCompositionStackMode(
  document: EkoDocument,
  operandIds: readonly string[],
): CompositionStackMode {
  if (!operandIds.length) return 'legacy'
  let anyStack = false
  let anyLegacy = false
  for (const id of operandIds) {
    if (operandHasActiveStackContext(document, id)) anyStack = true
    else anyLegacy = true
  }
  if (anyStack && anyLegacy) return 'blocked'
  return anyStack ? 'stacked' : 'legacy'
}

/** Shared active stack parent when every operand is a direct child of the same stacking group. */
export function getSharedActiveStackParent(
  document: EkoDocument,
  operandIds: readonly string[],
): { group: GroupElement; stack: GroupStackLayout } | null {
  if (!operandIds.length) return null
  const byId = new Map(document.elements.map((el) => [el.id, el]))
  let parentId: string | null = null
  for (const id of operandIds) {
    const el = byId.get(id)
    if (!el?.parentId) return null
    const parent = byId.get(el.parentId)
    if (!parent || parent.type !== 'group') return null
    const stack = normalizeGroupStackLayout(parent.properties.stack)
    if (!isActiveGroupStack(stack)) return null
    if (parentId == null) parentId = parent.id
    else if (parentId !== parent.id) return null
  }
  const group = byId.get(parentId!) as GroupElement
  const stack = normalizeGroupStackLayout(group.properties.stack)
  return stack && isActiveGroupStack(stack) ? { group, stack } : null
}

function allVisibleStackSiblingsSelected(
  document: EkoDocument,
  group: GroupElement,
  operandIds: readonly string[],
): boolean {
  const selected = new Set(operandIds)
  for (const childId of group.properties.childIds) {
    const child = document.elements.find((item) => item.id === childId)
    if (!child || !isStructurallyVisible(child)) continue
    if (!selected.has(childId)) return false
  }
  return true
}

/** Pack axis (vertical→y, horizontal→x) cannot honor edge align under stack packing. */
export function isPackAxisAlign(mode: AlignMode, stackMode: 'vertical' | 'horizontal'): boolean {
  const vertical = stackMode === 'vertical'
  switch (mode) {
    case 'left':
    case 'right':
    case 'centerHorizontal':
      return !vertical
    case 'top':
    case 'bottom':
    case 'centerVertical':
      return vertical
  }
}

export function stackAlignmentForAlignMode(mode: AlignMode): GroupStackAlignment {
  switch (mode) {
    case 'left':
    case 'top':
      return 'start'
    case 'right':
    case 'bottom':
      return 'end'
    case 'centerHorizontal':
    case 'centerVertical':
      return 'center'
  }
}

export type AlignModeBlockKind = 'pack' | 'partial' | 'mismatch'

/**
 * Read-only stack gates for a single align mode.
 * Does not mutate; does not run projection.
 */
export function resolveAlignModeBlock(
  document: EkoDocument,
  operandIds: readonly string[],
  mode: AlignMode,
  options?: { singleWithPageBounds?: boolean },
): { kind: AlignModeBlockKind; reason: string } | null {
  const shared = getSharedActiveStackParent(document, operandIds)
  if (!shared) return null
  const stackMode = shared.stack.mode === 'horizontal' ? 'horizontal' : 'vertical'

  if (isPackAxisAlign(mode, stackMode)) {
    if (options?.singleWithPageBounds && operandIds.length === 1) {
      return {
        kind: 'pack',
        reason:
          'Cannot align to page on the stack pack axis while a group stack is active',
      }
    }
    return {
      kind: 'pack',
      reason: 'Cannot edge-align on the stack pack axis while a group stack is active',
    }
  }

  if (options?.singleWithPageBounds && operandIds.length === 1) {
    return null
  }

  if (!allVisibleStackSiblingsSelected(document, shared.group, operandIds)) {
    return {
      kind: 'partial',
      reason:
        'Cannot edge-align a partial stack selection because unselected siblings anchor the stack column',
    }
  }

  const requiredAlignment = stackAlignmentForAlignMode(mode)
  if (shared.stack.alignment !== requiredAlignment) {
    return {
      kind: 'mismatch',
      reason: `Cannot ${mode} while stack cross-axis alignment is "${shared.stack.alignment}"`,
    }
  }

  return null
}

export function isDistributeModeOnPackAxis(
  mode: DistributeMode,
  stackMode: 'vertical' | 'horizontal',
): boolean {
  return mode === stackMode
}

export function resolvePackAxisDistributeBlock(
  document: EkoDocument,
  operandIds: readonly string[],
  mode: DistributeMode,
): string | null {
  const shared = getSharedActiveStackParent(document, operandIds)
  if (!shared) return null
  const stackMode = shared.stack.mode === 'horizontal' ? 'horizontal' : 'vertical'
  if (!isDistributeModeOnPackAxis(mode, stackMode)) return null
  return 'Cannot space, distribute, or tidy on the stack pack axis while a group stack is active'
}

export function resolvePartialStackSelectionBlock(
  document: EkoDocument,
  operandIds: readonly string[],
): string | null {
  const shared = getSharedActiveStackParent(document, operandIds)
  if (!shared) return null
  if (allVisibleStackSiblingsSelected(document, shared.group, operandIds)) return null
  return 'Cannot compose a partial stack selection because unselected siblings anchor the stack column'
}

export function getDirectActiveStackParentId(
  document: EkoDocument,
  elementId: string,
): string | null {
  const byId = new Map(document.elements.map((el) => [el.id, el]))
  const el = byId.get(elementId)
  if (!el?.parentId) return null
  const parent = byId.get(el.parentId)
  if (!parent || parent.type !== 'group') return null
  const stack = normalizeGroupStackLayout(parent.properties.stack)
  if (!isActiveGroupStack(stack)) return null
  return parent.id
}

export function resolveMultiStackSelectionBlock(
  document: EkoDocument,
  operandIds: readonly string[],
): string | null {
  const parentIds = new Set<string>()
  for (const id of operandIds) {
    const parentId = getDirectActiveStackParentId(document, id)
    if (parentId) parentIds.add(parentId)
  }
  if (parentIds.size <= 1) return null
  return 'Cannot compose a selection that spans multiple active stack parents'
}
