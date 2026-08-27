/**
 * Single source of truth for which elements may enter a selection set
 * in the current group-editing context (Ctrl+A, marquee, cycle, …).
 */
import type { EkoDocument } from '@/types/document'
import type { EkoElement } from '@/types/element'
import { isSelectableInGroupContext } from '@/core/groups/groupEditingContext'
import { templateRulesEngine } from '@/core/rules/TemplateRulesEngine'
import { SelectionEngine } from '@/core/selection/SelectionEngine'

function elementPassesSelectableContext(
  document: EkoDocument,
  el: EkoElement,
  activeGroupPath: readonly string[],
): boolean {
  return (
    el.visible !== false &&
    templateRulesEngine.can(el, 'select', document).allowed &&
    isSelectableInGroupContext(document, el.id, activeGroupPath)
  )
}

/** True when an element may be selected under the current group path. */
export function isElementSelectableInContext(
  document: EkoDocument,
  elementId: string,
  activeGroupPath: readonly string[],
): boolean {
  const el = document.elements.find((item) => item.id === elementId)
  if (!el) return false
  return elementPassesSelectableContext(document, el, activeGroupPath)
}

/** Element ids selectable under `activeGroupPath` (same rules as Ctrl+A). */
export function listSelectableElementIds(
  document: EkoDocument,
  activeGroupPath: readonly string[],
): string[] {
  return document.elements
    .filter((el) => elementPassesSelectableContext(document, el, activeGroupPath))
    .map((el) => el.id)
}

/** Keep only ids that pass {@link listSelectableElementIds} for the path. */
export function filterSelectableElementIds(
  document: EkoDocument,
  ids: readonly string[],
  activeGroupPath: readonly string[],
): string[] {
  if (ids.length === 0) return []
  const allowed = new Set(listSelectableElementIds(document, activeGroupPath))
  return ids.filter((id) => allowed.has(id))
}

export type MarqueeBox = {
  id: string
  x: number
  y: number
  width: number
  height: number
}

export type SelectionModifiers = {
  ctrlKey?: boolean
  metaKey?: boolean
  shiftKey?: boolean
}

/**
 * Marquee hit-test restricted to the same selectable set as Ctrl+A.
 * Boxes for non-selectable / out-of-context elements are ignored.
 */
export function resolveContextualMarqueeSelection(
  document: EkoDocument,
  activeGroupPath: readonly string[],
  boxes: readonly MarqueeBox[],
  marquee: { x1: number; y1: number; x2: number; y2: number },
  currentIds: readonly string[],
  modifiers: SelectionModifiers,
): string[] {
  const allowed = new Set(listSelectableElementIds(document, activeGroupPath))
  const hitIds = SelectionEngine.fromMarquee(
    boxes.filter((box) => allowed.has(box.id)),
    marquee,
  )
  const next = SelectionEngine.applyMarquee([...currentIds], hitIds, modifiers)
  return filterSelectableElementIds(document, next, activeGroupPath)
}

/**
 * Pointer drag-start on an object: if not already selected and context-valid,
 * replace selection with that id (same gesture can then move). Already-selected
 * (including multi) is preserved. Invalid context → no change.
 */
export function resolvePointerDragStartSelection(
  document: EkoDocument,
  activeGroupPath: readonly string[],
  currentIds: readonly string[],
  elementId: string,
): string[] {
  if (!isElementSelectableInContext(document, elementId, activeGroupPath)) {
    return [...currentIds]
  }
  if (currentIds.includes(elementId)) {
    return [...currentIds]
  }
  return SelectionEngine.replace([elementId])
}
