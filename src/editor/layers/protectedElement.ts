import type { EkoDocument } from '@/types/document'
import type { EkoElement } from '@/types/element'
import { isAuthorMasterEditing, isCustomerInteractionBlocked } from '@/core/permissions/elementPermissions'

/**
 * Template / system chrome the customer should recognize as protected.
 * Derived from element fields — never parallel state.
 */
export function isProtectedElement(element: EkoElement, document?: EkoDocument | null): boolean {
  return isCustomerInteractionBlocked(element, document)
}

export function protectedReason(element: EkoElement, document?: EkoDocument | null): string {
  if (isAuthorMasterEditing(document)) {
    return 'Elemento selecionado.'
  }
  if (element.category === 'system' || element.metadata?.guide) {
    return 'Elemento de sistema do template — não pode ser movido.'
  }
  if (element.category === 'brand' && !element.editable) {
    return 'Elemento de marca do template — protegido.'
  }
  if (!element.editable || element.locked) {
    return 'Elemento bloqueado para personalização do cliente.'
  }
  return 'Elemento protegido.'
}
