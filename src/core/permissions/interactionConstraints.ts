import type { EkoElement, ElementConstraints, RuleAction } from '@/types/element'

/**
 * Interaction constraint keys wired through TemplateRulesEngine.ACTION_CONSTRAINT_MAP.
 * `group` and `effects` exist on ElementConstraints but are NOT enforced yet — see GAP below.
 */
export type InteractionConstraintKey = keyof Pick<
  ElementConstraints,
  | 'selectable'
  | 'move'
  | 'resize'
  | 'rotate'
  | 'changeText'
  | 'changeFont'
  | 'changeColor'
  | 'replaceImage'
  | 'crop'
  | 'delete'
>

export interface InteractionConstraintSpec {
  key: InteractionConstraintKey
  label: string
  ruleAction: RuleAction
}

/** Author UI — only constraints consumed by TemplateRulesEngine today. */
export const AUTHOR_INTERACTION_CONSTRAINTS: readonly InteractionConstraintSpec[] = [
  { key: 'selectable', label: 'Select', ruleAction: 'select' },
  { key: 'move', label: 'Move', ruleAction: 'move' },
  { key: 'resize', label: 'Resize', ruleAction: 'resize' },
  { key: 'rotate', label: 'Rotate', ruleAction: 'rotate' },
  { key: 'changeText', label: 'Edit content', ruleAction: 'changeText' },
  { key: 'changeFont', label: 'Change font', ruleAction: 'changeFont' },
  { key: 'changeColor', label: 'Change color', ruleAction: 'changeColor' },
  { key: 'replaceImage', label: 'Replace image', ruleAction: 'replaceImage' },
  { key: 'crop', label: 'Crop', ruleAction: 'crop' },
  { key: 'delete', label: 'Delete', ruleAction: 'delete' },
] as const

/**
 * Read constraint value for UI.
 * Undefined means allowed (TemplateRulesEngine default when editable).
 */
export function readInteractionConstraint(
  element: EkoElement,
  key: InteractionConstraintKey,
): boolean {
  const value = element.constraints?.[key]
  return value !== false
}

/** Patch interaction constraints on a master element (Author only). */
export function applyInteractionConstraints(
  element: EkoElement,
  patch: Partial<Record<InteractionConstraintKey, boolean>>,
): EkoElement {
  const now = new Date().toISOString()
  return {
    ...element,
    updatedAt: now,
    metadata: { ...element.metadata, updatedAt: now },
    constraints: {
      ...element.constraints,
      ...patch,
    },
  }
}

/**
 * GAP (future epic): ElementConstraints.group and .effects are not mapped in
 * TemplateRulesEngine — toggling them has no Creator effect yet.
 */
