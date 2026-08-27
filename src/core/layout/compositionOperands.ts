/**
 * Composition operands for P0-B capability resolution.
 * Fail-closed — does not expand selection; does not mutate the document.
 */
import { isSelectableInGroupContext } from '@/core/groups/groupEditingContext'
import { templateRulesEngine } from '@/core/rules/TemplateRulesEngine'
import type { EkoDocument } from '@/types/document'
import type { EkoElement } from '@/types/element'

export type CompositionOperandResolution = EkoElement[] | 'blocked' | 'empty'

/**
 * Align / distribute / center / tidy operands: current group context only.
 * If any contextual operand cannot perform the required action(s), abort (`blocked`).
 */
export function resolveCompositionOperands(
  doc: EkoDocument,
  selected: readonly EkoElement[],
  path: readonly string[],
  actions: Array<'move' | 'resize'> = ['move'],
): CompositionOperandResolution {
  const elements = selected.filter((el) => isSelectableInGroupContext(doc, el.id, path))
  if (!elements.length) return 'empty'
  if (
    elements.some((el) =>
      actions.some((action) => !templateRulesEngine.can(el, action, doc).allowed),
    )
  ) {
    return 'blocked'
  }
  return elements
}
