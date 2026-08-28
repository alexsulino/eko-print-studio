import type { EkoElement, ElementConstraints } from '@/types/element'
import type { EkoDocument } from '@/types/document'

/** Author is editing an unlocked Template Master (not a customer Session). */
export function isAuthorMasterEditing(document?: EkoDocument | null): boolean {
  return document?.type === 'template' && document.permissions.lockMaster === false
}

/** Customer-facing edit permission — persisted on the element (`editable`). */
export function isCustomerEditable(element: EkoElement): boolean {
  return element.editable !== false
}

const CUSTOMER_EDITABLE_CONSTRAINTS: ElementConstraints = {
  selectable: true,
  move: true,
  resize: true,
  rotate: true,
  changeText: true,
  changeFont: true,
  changeColor: true,
  replaceImage: true,
  crop: true,
  delete: true,
  group: true,
  effects: true,
}

const CUSTOMER_LOCKED_CONSTRAINTS: ElementConstraints = {
  selectable: false,
  move: false,
  resize: false,
  rotate: false,
  changeText: false,
  changeFont: false,
  changeColor: false,
  replaceImage: false,
  crop: false,
  delete: false,
  group: false,
  effects: false,
}

/**
 * Apply customer Editable / Locked to an element.
 * Does not touch `element.locked` (hierarchy / layer lock — separate concern).
 */
export function applyCustomerEditable(element: EkoElement, editable: boolean): EkoElement {
  const patch = editable ? CUSTOMER_EDITABLE_CONSTRAINTS : CUSTOMER_LOCKED_CONSTRAINTS
  const now = new Date().toISOString()
  return {
    ...element,
    editable,
    selectable: editable,
    updatedAt: now,
    metadata: {
      ...element.metadata,
      updatedAt: now,
    },
    constraints: {
      ...element.constraints,
      ...patch,
      delete: editable ? (element.constraints.delete ?? true) : false,
    },
  }
}

/** Whether Creator / Session should treat the element as non-interactive. */
export function isCustomerInteractionBlocked(
  element: EkoElement,
  document?: EkoDocument | null,
): boolean {
  if (isAuthorMasterEditing(document)) return false
  if (element.metadata?.protected === true || element.metadata?.guide === true) return true
  if (element.category === 'system') return true
  return !element.editable || element.locked
}
