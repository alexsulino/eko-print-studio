/**
 * Read-only composition affordance capabilities (Align / Distribute / Tidy / Center).
 * Single authority for P0-B — does not mutate, does not execute composition.
 */
import type { EkoDocument } from '@/types/document'
import type { AlignMode, DistributeMode } from '@/types/interaction'
import { resolveCompositionOperands } from './compositionOperands'
import {
  resolveAlignModeBlock,
  resolveCompositionStackMode,
  resolveMultiStackSelectionBlock,
  resolvePackAxisDistributeBlock,
  resolvePartialStackSelectionBlock,
} from './compositionStackGates'

export type CompositionCapabilityReasonKind =
  | 'locked'
  | 'multi'
  | 'mixed'
  | 'partial'
  | 'pack'
  | 'mismatch'
  | 'minCount'

export interface CompositionCapabilities {
  align: {
    left: boolean
    center: boolean
    right: boolean
    top: boolean
    middle: boolean
    bottom: boolean
  }
  alignReasonKinds: Partial<
    Record<keyof CompositionCapabilities['align'], CompositionCapabilityReasonKind>
  >
  distribute: {
    horizontal: boolean
    vertical: boolean
    spacingHorizontal: boolean
    spacingVertical: boolean
    tidyHorizontal: boolean
    tidyVertical: boolean
  }
  distributeReasonKinds: {
    horizontal?: CompositionCapabilityReasonKind
    vertical?: CompositionCapabilityReasonKind
    tidyHorizontal?: CompositionCapabilityReasonKind
    tidyVertical?: CompositionCapabilityReasonKind
  }
  center: {
    horizontal: boolean
    vertical: boolean
  }
  reasons: {
    align?: string
    distribute?: string
    tidy?: string
    center?: string
  }
  reasonKinds: {
    align?: CompositionCapabilityReasonKind
    distribute?: CompositionCapabilityReasonKind
    tidy?: CompositionCapabilityReasonKind
    center?: CompositionCapabilityReasonKind
  }
}

const ALIGN_MODE_KEYS: Array<{
  key: keyof CompositionCapabilities['align']
  mode: AlignMode
}> = [
  { key: 'left', mode: 'left' },
  { key: 'center', mode: 'centerHorizontal' },
  { key: 'right', mode: 'right' },
  { key: 'top', mode: 'top' },
  { key: 'middle', mode: 'centerVertical' },
  { key: 'bottom', mode: 'bottom' },
]

/** Portuguese tooltips — differentiate primary fail-closed cases. */
export function compositionCapabilityTooltip(
  kind: CompositionCapabilityReasonKind | undefined,
  fallback: string,
): string {
  switch (kind) {
    case 'partial':
      return 'Indisponível: seleção parcial em stack'
    case 'multi':
      return 'Indisponível: múltiplos stacks'
    case 'mixed':
      return 'Indisponível: seleção mista stack/legado'
    case 'mismatch':
      return 'Indisponível: alinhamento do stack'
    case 'pack':
      return 'Indisponível: eixo de empilhamento (pack)'
    case 'locked':
      return 'Indisponível: elemento bloqueado ou imóvel'
    case 'minCount':
      return fallback
    default:
      return fallback
  }
}

function emptyCapabilities(allEnabled: boolean): CompositionCapabilities {
  const v = allEnabled
  return {
    align: {
      left: v,
      center: v,
      right: v,
      top: v,
      middle: v,
      bottom: v,
    },
    alignReasonKinds: {},
    distribute: {
      horizontal: v,
      vertical: v,
      spacingHorizontal: v,
      spacingVertical: v,
      tidyHorizontal: v,
      tidyVertical: v,
    },
    distributeReasonKinds: {},
    center: { horizontal: v, vertical: v },
    reasons: {},
    reasonKinds: {},
  }
}

type StructuralKind = 'locked' | 'multi' | 'mixed' | 'partial'

function resolveStructuralBlock(
  document: EkoDocument,
  operandIds: readonly string[],
  options: { includePartial: boolean },
): { kind: StructuralKind; reason: string } | null {
  const multi = resolveMultiStackSelectionBlock(document, operandIds)
  if (multi) return { kind: 'multi', reason: multi }

  if (resolveCompositionStackMode(document, operandIds) === 'blocked') {
    return {
      kind: 'mixed',
      reason: 'Cannot compose a mixed stack and non-stack selection',
    }
  }

  if (options.includePartial) {
    const partial = resolvePartialStackSelectionBlock(document, operandIds)
    if (partial) return { kind: 'partial', reason: partial }
  }

  return null
}

/**
 * Pure capability snapshot for composition toolbar affordances.
 * Equalize is intentionally excluded (DEFERRED — EQUALIZE-P).
 */
export function resolveCompositionCapabilities(
  document: EkoDocument | null | undefined,
  selectedIds: readonly string[],
  activeGroupPath: readonly string[] = [],
): CompositionCapabilities {
  if (!document || selectedIds.length === 0) {
    return emptyCapabilities(false)
  }

  const selected = selectedIds
    .map((id) => document.elements.find((el) => el.id === id))
    .filter((el): el is NonNullable<typeof el> => Boolean(el))

  const operands = resolveCompositionOperands(document, selected, activeGroupPath)
  if (operands === 'empty') {
    return emptyCapabilities(false)
  }
  if (operands === 'blocked') {
    const caps = emptyCapabilities(false)
    const tip = compositionCapabilityTooltip('locked', '')
    caps.reasons = { align: tip, distribute: tip, tidy: tip, center: tip }
    caps.reasonKinds = {
      align: 'locked',
      distribute: 'locked',
      tidy: 'locked',
      center: 'locked',
    }
    return caps
  }

  const operandIds = operands.map((el) => el.id)
  const count = operands.length
  const caps = emptyCapabilities(true)

  const alignStructural = resolveStructuralBlock(document, operandIds, {
    includePartial: false,
  })

  for (const { key, mode } of ALIGN_MODE_KEYS) {
    let enabled = count >= 1
    let kind: CompositionCapabilityReasonKind | undefined

    if (!enabled) {
      kind = 'minCount'
    } else if (alignStructural) {
      enabled = false
      kind = alignStructural.kind
    } else {
      const modeBlock = resolveAlignModeBlock(document, operandIds, mode, {
        singleWithPageBounds: count === 1,
      })
      if (modeBlock) {
        enabled = false
        kind = modeBlock.kind
      }
    }

    caps.align[key] = enabled
    if (!enabled && kind) {
      caps.alignReasonKinds[key] = kind
      if (!caps.reasonKinds.align) {
        caps.reasonKinds.align = kind
        caps.reasons.align = compositionCapabilityTooltip(kind, '')
      }
    }
  }

  const distStructural = resolveStructuralBlock(document, operandIds, {
    includePartial: true,
  })

  const axisEnabled = (
    mode: DistributeMode,
    minCount: number,
  ): { enabled: boolean; kind?: CompositionCapabilityReasonKind } => {
    if (count < minCount) return { enabled: false, kind: 'minCount' }
    if (distStructural) return { enabled: false, kind: distStructural.kind }
    const pack = resolvePackAxisDistributeBlock(document, operandIds, mode)
    if (pack) return { enabled: false, kind: 'pack' }
    return { enabled: true }
  }

  const distH = axisEnabled('horizontal', 3)
  const distV = axisEnabled('vertical', 3)
  const spaceH = axisEnabled('horizontal', 3)
  const spaceV = axisEnabled('vertical', 3)
  const tidyH = axisEnabled('horizontal', 2)
  const tidyV = axisEnabled('vertical', 2)

  caps.distribute.horizontal = distH.enabled
  caps.distribute.vertical = distV.enabled
  caps.distribute.spacingHorizontal = spaceH.enabled
  caps.distribute.spacingVertical = spaceV.enabled
  caps.distribute.tidyHorizontal = tidyH.enabled
  caps.distribute.tidyVertical = tidyV.enabled
  caps.distributeReasonKinds.horizontal = distH.kind
  caps.distributeReasonKinds.vertical = distV.kind
  caps.distributeReasonKinds.tidyHorizontal = tidyH.kind
  caps.distributeReasonKinds.tidyVertical = tidyV.kind

  if (distStructural) {
    caps.reasonKinds.distribute = distStructural.kind
    caps.reasons.distribute = compositionCapabilityTooltip(distStructural.kind, '')
    caps.reasonKinds.tidy = distStructural.kind
    caps.reasons.tidy = compositionCapabilityTooltip(distStructural.kind, '')
  } else {
    const distKind = [distH.kind, distV.kind, spaceH.kind, spaceV.kind].find(
      (k) => k && k !== 'minCount',
    )
    if (distKind) {
      caps.reasonKinds.distribute = distKind
      caps.reasons.distribute = compositionCapabilityTooltip(distKind, '')
    }
    const tidyKind = [tidyH.kind, tidyV.kind].find((k) => k && k !== 'minCount')
    if (tidyKind) {
      caps.reasonKinds.tidy = tidyKind
      caps.reasons.tidy = compositionCapabilityTooltip(tidyKind, '')
    }
  }

  // Center: partial/multi/mixed — NOT pack-axis gated
  const centerStructural = resolveStructuralBlock(document, operandIds, {
    includePartial: true,
  })
  const centerOk = count >= 1 && !centerStructural
  caps.center.horizontal = centerOk
  caps.center.vertical = centerOk
  if (centerStructural) {
    caps.reasonKinds.center = centerStructural.kind
    caps.reasons.center = compositionCapabilityTooltip(centerStructural.kind, '')
  }

  return caps
}
