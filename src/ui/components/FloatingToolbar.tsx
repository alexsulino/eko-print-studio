import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/ui/components/Button'
import { useEditorSession, useEditorSnapshot } from '@/sdk/react/EditorProvider'
import {
  FLOATING_TOOLBAR_FALLBACK_SIZE,
  resolveFloatingToolbarPosition,
  type FloatingToolbarPosition,
  type SelectionScreenBoundsPayload,
} from '@/editor/canvas'
import { useOptionalSelectionScreenBoundsBridge } from '@/editor/canvas/SelectionScreenBoundsContext'
import { resolveFloatingToolbarActions } from '@/core/selection/resolveFloatingToolbarActions'
import {
  compositionCapabilityTooltip,
  resolveCompositionCapabilities,
  type CompositionCapabilities,
} from '@/core/layout'
import type { AlignMode } from '@/types/interaction'

type ToolbarItem = {
  id: string
  label: string
  title?: string
  run: () => void
  danger?: boolean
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
 * Canva-like floating toolbar — actions via SDK; position via per-tree screen-bounds bridge.
 * Object actions: resolveFloatingToolbarActions.
 * Composition Align/Center: resolveCompositionCapabilities (P0-B) — no Equalize/Distribute/Tidy.
 */
export function FloatingToolbar() {
  const session = useEditorSession()
  const snap = useEditorSnapshot()
  const bridge = useOptionalSelectionScreenBoundsBridge()
  const rootRef = useRef<HTMLDivElement>(null)
  const [anchor, setAnchor] = useState<SelectionScreenBoundsPayload>(null)
  const [toolbarSize, setToolbarSize] = useState<{ width: number; height: number }>({
    width: FLOATING_TOOLBAR_FALLBACK_SIZE.width,
    height: FLOATING_TOOLBAR_FALLBACK_SIZE.height,
  })

  const actionCaps = useMemo(
    () =>
      resolveFloatingToolbarActions(
        snap.document,
        snap.selectedIds,
        snap.activeGroupPath ?? [],
      ),
    [snap.document, snap.selectedIds, snap.activeGroupPath],
  )

  const compositionCaps = useMemo(
    () =>
      resolveCompositionCapabilities(
        snap.document,
        snap.selectedIds,
        snap.activeGroupPath ?? [],
      ),
    [snap.document, snap.selectedIds, snap.activeGroupPath],
  )

  const type = session.getObjectType()

  useEffect(() => {
    if (!bridge) {
      setAnchor(null)
      return
    }
    return bridge.subscribe(setAnchor)
  }, [bridge])

  useLayoutEffect(() => {
    const el = rootRef.current
    if (!el) return
    const measure = () => {
      const rect = el.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        setToolbarSize({ width: rect.width, height: rect.height })
      }
    }
    measure()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    ro?.observe(el)
    return () => ro?.disconnect()
  }, [snap.selectedIds.length, actionCaps, compositionCaps])

  const actions = useMemo(() => {
    if (snap.selectedIds.length === 0) return [] as ToolbarItem[]
    const items: ToolbarItem[] = []

    if (actionCaps.flip) {
      items.push({
        id: 'flip-h',
        label: 'Flip H',
        run: () => session.flipSelected('horizontal'),
      })
      items.push({
        id: 'flip-v',
        label: 'Flip V',
        run: () => session.flipSelected('vertical'),
      })
    }

    if (actionCaps.duplicate) {
      items.push({
        id: 'duplicate',
        label: 'Duplicate',
        run: () => session.duplicateSelected(),
      })
    }
    if (actionCaps.group) {
      items.push({
        id: 'group',
        label: 'Group',
        run: () => session.groupSelected(),
      })
    }
    if (actionCaps.ungroup) {
      items.push({
        id: 'ungroup',
        label: 'Ungroup',
        run: () => session.ungroupSelected(),
      })
    }

    for (const action of ALIGN_ACTIONS) {
      if (!compositionCaps.align[action.key]) continue
      items.push({
        id: action.id,
        label: action.label,
        title: action.title,
        run: () => session.alignSelected(action.mode),
      })
    }

    if (compositionCaps.center.horizontal) {
      items.push({
        id: 'center-h',
        label: '⊙H',
        title: compositionCapabilityTooltip(
          compositionCaps.reasonKinds.center,
          'Centralizar horizontalmente na área',
        ),
        run: () => session.centerSelectedHorizontally('trim'),
      })
    }
    if (compositionCaps.center.vertical) {
      items.push({
        id: 'center-v',
        label: '⊙V',
        title: compositionCapabilityTooltip(
          compositionCaps.reasonKinds.center,
          'Centralizar verticalmente na área',
        ),
        run: () => session.centerSelectedVertically('trim'),
      })
    }

    if (actionCaps.delete) {
      items.push({
        id: 'delete',
        label: 'Delete',
        run: () => session.deleteSelected(),
        danger: true,
      })
    }

    return items
  }, [actionCaps, compositionCaps, session, snap.selectedIds.length])

  const position: FloatingToolbarPosition | null = useMemo(() => {
    if (!anchor) return null
    return resolveFloatingToolbarPosition(
      anchor.selection,
      { width: anchor.hostWidth, height: anchor.hostHeight },
      toolbarSize,
    )
  }, [anchor, toolbarSize])

  if (!actions.length || snap.selectedIds.length === 0 || !position) return null

  return (
    <div
      ref={rootRef}
      className="eko-floating-toolbar"
      data-testid="floating-toolbar"
      data-placement={position.placement}
      role="toolbar"
      aria-label={`Ferramentas · ${type ?? 'seleção'}`}
      style={{
        left: position.left,
        top: position.top,
      }}
    >
      {actions.map((action) => (
        <Button
          key={action.id}
          variant={action.danger ? 'danger' : 'ghost'}
          data-testid={`floating-toolbar-${action.id}`}
          title={action.title}
          onClick={action.run}
        >
          {action.label}
        </Button>
      ))}
    </div>
  )
}
