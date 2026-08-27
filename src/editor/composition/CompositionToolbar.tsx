import { useMemo } from 'react'
import type { AlignMode, DistributeMode } from '@/types/interaction'
import {
  compositionCapabilityTooltip,
  resolveCompositionCapabilities,
  type CompositionCapabilities,
  type CompositionCapabilityReasonKind,
} from '@/core/layout'
import { Button } from '@/ui/components/Button'
import { useEditorSnapshot } from '@/sdk/react/EditorProvider'
import './composition.css'

interface CompositionAction {
  id: string
  label: string
  title: string
  disabled?: boolean
  /** Affordance only — P0-B Core does not execute composition mutations. */
  onActivate?: () => void
}

function alignTitle(
  caps: CompositionCapabilities,
  key: keyof CompositionCapabilities['align'],
  enabledTitle: string,
): string {
  if (caps.align[key]) return enabledTitle
  return compositionCapabilityTooltip(caps.alignReasonKinds[key] ?? caps.reasonKinds.align, enabledTitle)
}

function distTitle(
  enabled: boolean,
  kind: CompositionCapabilityReasonKind | undefined,
  enabledTitle: string,
): string {
  if (enabled) return enabledTitle
  return compositionCapabilityTooltip(kind, enabledTitle)
}

const ALIGN_ACTIONS: Array<{
  id: string
  label: string
  title: string
  mode: AlignMode
  key: keyof CompositionCapabilities['align']
}> = [
  { id: 'align-left', label: '←', title: 'Alinhar à esquerda', mode: 'left', key: 'left' },
  {
    id: 'align-h-center',
    label: '↔',
    title: 'Alinhar centros horizontais',
    mode: 'centerHorizontal',
    key: 'center',
  },
  { id: 'align-right', label: '→', title: 'Alinhar à direita', mode: 'right', key: 'right' },
  { id: 'align-top', label: '↑', title: 'Alinhar ao topo', mode: 'top', key: 'top' },
  {
    id: 'align-v-center',
    label: '↕',
    title: 'Alinhar centros verticais',
    mode: 'centerVertical',
    key: 'middle',
  },
  { id: 'align-bottom', label: '↓', title: 'Alinhar à base', mode: 'bottom', key: 'bottom' },
]

/**
 * Minimal composition affordance chrome for P0-B.
 * Consumes resolveCompositionCapabilities only — no Equalize, z-order, or group actions.
 * Does not execute F2 / projected composition mutations.
 */
export function CompositionToolbar() {
  const snap = useEditorSnapshot()

  const capabilities = useMemo(
    () =>
      resolveCompositionCapabilities(
        snap.document,
        snap.selectedIds,
        snap.activeGroupPath ?? [],
      ),
    [snap.document, snap.selectedIds, snap.activeGroupPath],
  )

  const actions = useMemo(() => {
    const list: CompositionAction[] = []

    for (const action of ALIGN_ACTIONS) {
      list.push({
        id: action.id,
        label: action.label,
        title: alignTitle(capabilities, action.key, action.title),
        disabled: !capabilities.align[action.key],
      })
    }

    list.push(
      {
        id: 'center-trim-h',
        label: '⊙H',
        title: compositionCapabilityTooltip(
          capabilities.reasonKinds.center,
          'Centralizar horizontalmente na área',
        ),
        disabled: !capabilities.center.horizontal,
      },
      {
        id: 'center-trim-v',
        label: '⊙V',
        title: compositionCapabilityTooltip(
          capabilities.reasonKinds.center,
          'Centralizar verticalmente na área',
        ),
        disabled: !capabilities.center.vertical,
      },
    )

    const dist = (
      id: string,
      label: string,
      title: string,
      enabled: boolean,
      kind: CompositionCapabilityReasonKind | undefined,
      _mode: DistributeMode,
    ): CompositionAction => ({
      id,
      label,
      title: distTitle(enabled, kind, title),
      disabled: !enabled,
    })

    list.push(
      dist(
        'dist-h',
        'Distr H',
        'Distribuir centros horizontalmente',
        capabilities.distribute.horizontal,
        capabilities.distributeReasonKinds.horizontal ?? capabilities.reasonKinds.distribute,
        'horizontal',
      ),
      dist(
        'dist-v',
        'Distr V',
        'Distribuir centros verticalmente',
        capabilities.distribute.vertical,
        capabilities.distributeReasonKinds.vertical ?? capabilities.reasonKinds.distribute,
        'vertical',
      ),
      dist(
        'space-h',
        'Esp H',
        'Espaçamento horizontal igual',
        capabilities.distribute.spacingHorizontal,
        capabilities.distributeReasonKinds.horizontal ?? capabilities.reasonKinds.distribute,
        'horizontal',
      ),
      dist(
        'space-v',
        'Esp V',
        'Espaçamento vertical igual',
        capabilities.distribute.spacingVertical,
        capabilities.distributeReasonKinds.vertical ?? capabilities.reasonKinds.distribute,
        'vertical',
      ),
      dist(
        'tidy-h',
        'Tidy H',
        'Organizar horizontalmente',
        capabilities.distribute.tidyHorizontal,
        capabilities.distributeReasonKinds.tidyHorizontal ?? capabilities.reasonKinds.tidy,
        'horizontal',
      ),
      dist(
        'tidy-v',
        'Tidy V',
        'Organizar verticalmente',
        capabilities.distribute.tidyVertical,
        capabilities.distributeReasonKinds.tidyVertical ?? capabilities.reasonKinds.tidy,
        'vertical',
      ),
    )

    return list
  }, [capabilities])

  if (snap.selectedIds.length === 0) return null

  return (
    <div
      className="eko-composition-toolbar"
      data-testid="composition-toolbar"
      role="toolbar"
      aria-label="Composição"
    >
      {actions.map((action) => (
        <Button
          key={action.id}
          variant="ghost"
          data-testid={`composition-${action.id}`}
          title={action.title}
          disabled={action.disabled}
          onClick={() => {
            if (action.disabled) return
            action.onActivate?.()
          }}
        >
          {action.label}
        </Button>
      ))}
    </div>
  )
}
