/**
 * Minimal Lock/Hide affordance gate for ContextMenu (P0-C.5).
 * Does NOT import Author mutation APIs, Visibility Epic, or full elementPermissions.
 */
import { isSelectableInGroupContext } from '@/core/groups/groupEditingContext'
import type { EkoDocument } from '@/types/document'
import type { EkoElement } from '@/types/element'

/** Structural / customer blocks for Creator — no Visibility Epic. */
function isStructurallyBlocked(element: EkoElement, document?: EkoDocument | null): boolean {
  // Unlocked template master editing is not a customer surface.
  if (document?.type === 'template' && document.permissions.lockMaster === false) return false
  if (element.metadata?.protected === true || element.metadata?.guide === true) return true
  if (element.category === 'system') return true
  return element.editable === false || element.locked === true
}

/**
 * Whether Lock/Unlock/Hide/Show may be offered for a single element in context.
 * Unlock of a locked editable (non-protected) element remains allowed.
 */
export function canToggleLockOrHide(
  document: EkoDocument,
  element: EkoElement,
  activeGroupPath: readonly string[],
): boolean {
  if (!isSelectableInGroupContext(document, element.id, activeGroupPath)) return false
  if (!isStructurallyBlocked(element, document)) return true
  if (element.locked && element.editable !== false) {
    const guideOrSystem =
      element.metadata?.protected === true ||
      element.metadata?.guide === true ||
      element.category === 'system'
    return !guideOrSystem
  }
  return false
}
