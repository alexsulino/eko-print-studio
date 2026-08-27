/**
 * Shared Flip permission — used by FlipElement command and floating-toolbar resolver.
 *
 * Flip is NOT resize: it only negates scaleX/scaleY (mirror).
 * ObjectCapabilities.flip is the type affordance; TemplateRulesEngine 'edit'
 * covers lock / editable / canEdit without resize constraints.
 */
import { objectRegistry } from '@/core/registry/ObjectRegistry'
import { templateRulesEngine } from '@/core/rules/TemplateRulesEngine'
import type { EkoDocument } from '@/types/document'
import { DEFAULT_CAPABILITIES, type EkoElement } from '@/types/element'

export function canFlipElement(
  document: EkoDocument,
  element: EkoElement,
): { allowed: boolean; reason?: string } {
  const caps = objectRegistry.capabilities(element.type) ?? DEFAULT_CAPABILITIES
  if (caps.flip !== true) {
    return { allowed: false, reason: 'Object type does not support flip' }
  }
  const decision = templateRulesEngine.can(element, 'edit', document)
  if (!decision.allowed) {
    return { allowed: false, reason: decision.reason || 'Edit rules deny flip' }
  }
  return { allowed: true }
}
