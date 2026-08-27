/**
 * Floating toolbar action affordances (Duplicate / Delete / Group / Ungroup / Flip).
 * Read-only gates — view must not invent selection/group rules inline.
 *
 * Uses official `activeGroupPath` (same source as selection / composition operands).
 * Fail-closed: any invalid / out-of-context selected id disables mutating actions.
 */
import { isSelectableInGroupContext } from '@/core/groups/groupEditingContext'
import { canFlipElement } from '@/core/permissions/canFlipElement'
import { objectRegistry } from '@/core/registry/ObjectRegistry'
import { templateRulesEngine } from '@/core/rules/TemplateRulesEngine'
import type { EkoDocument } from '@/types/document'
import { DEFAULT_CAPABILITIES, type EkoElement } from '@/types/element'

export type FloatingToolbarActionId = 'duplicate' | 'delete' | 'group' | 'ungroup'

export type FloatingToolbarActionReason =
  | 'empty'
  | 'missing'
  | 'context'
  | 'locked'
  | 'capability'
  | 'minCount'
  | 'notGroup'
  | 'multi'
  | 'permission'

export interface FloatingToolbarActions {
  duplicate: boolean
  delete: boolean
  group: boolean
  ungroup: boolean
  /** Flip affordance (ObjectCapabilities.flip + edit rules). */
  flip: boolean
  reasons: Partial<Record<FloatingToolbarActionId | 'flip', FloatingToolbarActionReason>>
}

function denied(all: boolean): FloatingToolbarActions {
  return {
    duplicate: all,
    delete: all,
    group: all,
    ungroup: all,
    flip: all,
    reasons: {},
  }
}

/** Locked / immovable via HEAD templateRulesEngine (same family as P0-B). */
function isLockedOrImmovable(document: EkoDocument, el: EkoElement): boolean {
  if (el.locked) return true
  return !templateRulesEngine.can(el, 'move', document).allowed
}

function typeCaps(el: EkoElement) {
  return objectRegistry.capabilities(el.type) ?? DEFAULT_CAPABILITIES
}

function isGroupable(el: EkoElement): boolean {
  if (typeCaps(el).groupable === false) return false
  if (el.constraints?.group === false) return false
  return true
}

function canDeleteElement(document: EkoDocument, el: EkoElement): boolean {
  if (typeCaps(el).delete === false) return false
  if (!templateRulesEngine.can(el, 'delete', document).allowed) return false
  if (isLockedOrImmovable(document, el)) return false
  return true
}

function canDuplicateElement(document: EkoDocument, el: EkoElement): boolean {
  if (!templateRulesEngine.can(el, 'select', document).allowed) return false
  if (isLockedOrImmovable(document, el)) return false
  return true
}

/**
 * Resolve which floating-toolbar core actions are safe for the current selection.
 */
export function resolveFloatingToolbarActions(
  document: EkoDocument | null | undefined,
  selectedIds: readonly string[],
  activeGroupPath: readonly string[] = [],
): FloatingToolbarActions {
  if (!document || selectedIds.length === 0) {
    const empty = denied(false)
    empty.reasons = {
      duplicate: 'empty',
      delete: 'empty',
      group: 'empty',
      ungroup: 'empty',
      flip: 'empty',
    }
    return empty
  }

  const result = denied(false)
  const elements: EkoElement[] = []

  for (const id of selectedIds) {
    const el = document.elements.find((item) => item.id === id)
    if (!el) {
      result.reasons = {
        duplicate: 'missing',
        delete: 'missing',
        group: 'missing',
        ungroup: 'missing',
        flip: 'missing',
      }
      return result
    }
    elements.push(el)
  }

  const outOfContext = elements.some(
    (el) => !isSelectableInGroupContext(document, el.id, activeGroupPath),
  )
  if (outOfContext) {
    result.reasons = {
      duplicate: 'context',
      delete: 'context',
      group: 'context',
      ungroup: 'context',
      flip: 'context',
    }
    return result
  }

  const primary = elements[0]!

  const anyLocked = elements.some((el) => isLockedOrImmovable(document, el))
  if (anyLocked) {
    result.reasons.duplicate = 'locked'
    result.reasons.delete = 'locked'
    result.reasons.group = 'locked'
    result.reasons.ungroup = 'locked'
    result.reasons.flip = 'locked'
    return result
  }

  if (elements.every((el) => canFlipElement(document, el).allowed)) {
    result.flip = true
  } else {
    result.reasons.flip = 'capability'
  }

  const canAdd =
    document.permissions.canAddElements !== false && document.rules.allowAddElements !== false
  if (!canAdd) {
    result.reasons.duplicate = 'permission'
  } else if (elements.every((el) => canDuplicateElement(document, el))) {
    result.duplicate = true
  } else {
    result.reasons.duplicate = 'capability'
  }

  const canDeleteDoc =
    document.permissions.canDeleteElements !== false &&
    document.rules.allowDeleteElements !== false
  if (!canDeleteDoc) {
    result.reasons.delete = 'permission'
  } else if (elements.every((el) => canDeleteElement(document, el))) {
    result.delete = true
  } else {
    result.reasons.delete = 'capability'
  }

  if (elements.length < 2) {
    result.reasons.group = 'minCount'
  } else if (!document.permissions.canEdit) {
    result.reasons.group = 'permission'
  } else if (!elements.every(isGroupable)) {
    result.reasons.group = 'capability'
  } else if (elements.some((el) => !templateRulesEngine.can(el, 'move', document).allowed)) {
    result.reasons.group = 'locked'
  } else {
    result.group = true
  }

  if (elements.length !== 1) {
    result.reasons.ungroup = elements.length === 0 ? 'empty' : 'multi'
  } else if (primary.type !== 'group') {
    result.reasons.ungroup = 'notGroup'
  } else if (!document.permissions.canEdit) {
    result.reasons.ungroup = 'permission'
  } else if (!templateRulesEngine.can(primary, 'move', document).allowed) {
    result.reasons.ungroup = 'locked'
  } else {
    result.ungroup = true
  }

  return result
}
