import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useEditorSession, useEditorSnapshot } from '@/sdk/react/EditorProvider'
import { resolveFloatingToolbarActions } from '@/core/selection/resolveFloatingToolbarActions'
import {
  resolveCompositionCapabilities,
  type CompositionCapabilities,
} from '@/core/layout'
import { canToggleLockOrHide } from '@/core/permissions/lockHideGate'
import type { AlignMode } from '@/types/interaction'
import type { EkoElement } from '@/types/element'

export interface ContextMenuItem {
  id: string
  label: string
  shortcut?: string
  disabled?: boolean
  separatorBefore?: boolean
  run: () => void
}

const MENU_FALLBACK_SIZE = { width: 220, height: 360 } as const

const CANVAS_SELECTOR = '[data-eko-canvas], .eko-editor-layout__canvas'

const ALIGN_ACTIONS: Array<{
  id: string
  label: string
  mode: AlignMode
  key: keyof CompositionCapabilities['align']
}> = [
  { id: 'align-left', label: 'Alinhar à esquerda', mode: 'left', key: 'left' },
  {
    id: 'align-center-h',
    label: 'Alinhar centro horizontal',
    mode: 'centerHorizontal',
    key: 'center',
  },
  { id: 'align-right', label: 'Alinhar à direita', mode: 'right', key: 'right' },
  { id: 'align-top', label: 'Alinhar ao topo', mode: 'top', key: 'top' },
  {
    id: 'align-center-v',
    label: 'Alinhar centro vertical',
    mode: 'centerVertical',
    key: 'middle',
  },
  { id: 'align-bottom', label: 'Alinhar à base', mode: 'bottom', key: 'bottom' },
]

/** Pointer-anchored clamp — menu must stay fully inside the viewport. */
export function clampContextMenuPosition(
  requestedX: number,
  requestedY: number,
  menuWidth: number,
  menuHeight: number,
  viewportWidth: number,
  viewportHeight: number,
): { x: number; y: number } {
  const maxX = Math.max(0, viewportWidth - menuWidth)
  const maxY = Math.max(0, viewportHeight - menuHeight)
  return {
    x: Math.min(Math.max(0, requestedX), maxX),
    y: Math.min(Math.max(0, requestedY), maxY),
  }
}

/**
 * Secondary contextual surface for existing session operations.
 * Object gates: resolveFloatingToolbarActions (C.2).
 * Align/Center gates: resolveCompositionCapabilities (P0-B).
 * Arrange / Lock / Hide: single-selection + lockHideGate.
 * Equalize / Distribute / Tidy: intentionally absent.
 */
export function ContextMenuHost() {
  const session = useEditorSession()
  const snap = useEditorSnapshot()
  const menuRef = useRef<HTMLDivElement>(null)
  const [rawPos, setRawPos] = useState<{ x: number; y: number } | null>(null)
  const [menuSize, setMenuSize] = useState<{ width: number; height: number }>({
    width: MENU_FALLBACK_SIZE.width,
    height: MENU_FALLBACK_SIZE.height,
  })

  const closeMenu = () => setRawPos(null)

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

  const singleId = snap.selectedIds.length === 1 ? snap.selectedIds[0]! : null
  const singleEl: EkoElement | null =
    singleId && snap.document
      ? (snap.document.elements.find((el) => el.id === singleId) ?? null)
      : null

  const arrangeEnabled = snap.selectedIds.length === 1 && Boolean(singleEl)
  const lockHideEnabled =
    Boolean(snap.document && singleEl) &&
    canToggleLockOrHide(snap.document!, singleEl!, snap.activeGroupPath ?? [])

  const items = useMemo<ContextMenuItem[]>(() => {
    const hasSelection = snap.selectedIds.length > 0
    const list: ContextMenuItem[] = [
      {
        id: 'undo',
        label: 'Desfazer',
        shortcut: 'Ctrl+Z',
        disabled: !snap.canUndo,
        run: () => session.undo(),
      },
      {
        id: 'redo',
        label: 'Refazer',
        shortcut: 'Ctrl+Y',
        disabled: !snap.canRedo,
        run: () => session.redo(),
      },
      {
        id: 'copy',
        label: 'Copiar',
        shortcut: 'Ctrl+C',
        separatorBefore: true,
        disabled: !hasSelection,
        run: () => session.copySelected(),
      },
      {
        id: 'paste',
        label: 'Colar',
        shortcut: 'Ctrl+V',
        run: () => session.pasteClipboard(),
      },
      {
        id: 'duplicate',
        label: 'Duplicar',
        shortcut: 'Ctrl+D',
        disabled: !actionCaps.duplicate,
        run: () => session.duplicateSelected(),
      },
      {
        id: 'delete',
        label: 'Excluir',
        shortcut: 'Del',
        disabled: !actionCaps.delete,
        run: () => session.deleteSelected(),
      },
      {
        id: 'group',
        label: 'Agrupar',
        separatorBefore: true,
        disabled: !actionCaps.group,
        run: () => session.groupSelected(),
      },
      {
        id: 'ungroup',
        label: 'Desagrupar',
        disabled: !actionCaps.ungroup,
        run: () => session.ungroupSelected(),
      },
    ]

    if (actionCaps.flip) {
      list.push(
        {
          id: 'flip-h',
          label: 'Espelhar H',
          separatorBefore: true,
          run: () => session.flipSelected('horizontal'),
        },
        {
          id: 'flip-v',
          label: 'Espelhar V',
          run: () => session.flipSelected('vertical'),
        },
      )
    }

    for (const action of ALIGN_ACTIONS) {
      list.push({
        id: action.id,
        label: action.label,
        separatorBefore: action.id === 'align-left',
        disabled: !compositionCaps.align[action.key],
        run: () => session.alignSelected(action.mode),
      })
    }

    list.push(
      {
        id: 'center-h',
        label: 'Centralizar H',
        separatorBefore: true,
        disabled: !compositionCaps.center.horizontal,
        run: () => session.centerSelectedHorizontally('trim'),
      },
      {
        id: 'center-v',
        label: 'Centralizar V',
        disabled: !compositionCaps.center.vertical,
        run: () => session.centerSelectedVertically('trim'),
      },
    )

    list.push(
      {
        id: 'bring-forward',
        label: 'Avançar',
        separatorBefore: true,
        disabled: !arrangeEnabled,
        run: () => session.bringForwardSelected(),
      },
      {
        id: 'bring-front',
        label: 'Trazer ao topo',
        disabled: !arrangeEnabled,
        run: () => session.bringToFrontSelected(),
      },
      {
        id: 'send-backward',
        label: 'Recuar',
        disabled: !arrangeEnabled,
        run: () => session.sendBackwardSelected(),
      },
      {
        id: 'send-back',
        label: 'Enviar ao fundo',
        disabled: !arrangeEnabled,
        run: () => session.sendToBackSelected(),
      },
    )

    if (singleEl?.locked) {
      list.push({
        id: 'unlock',
        label: 'Desbloquear',
        separatorBefore: true,
        disabled: !lockHideEnabled,
        run: () => session.setElementLocked(singleEl.id, false),
      })
    } else {
      list.push({
        id: 'lock',
        label: 'Bloquear',
        separatorBefore: true,
        disabled: !lockHideEnabled,
        run: () => {
          if (!singleEl) return
          session.setElementLocked(singleEl.id, true)
        },
      })
    }

    if (singleEl && singleEl.visible === false) {
      list.push({
        id: 'show',
        label: 'Mostrar',
        disabled: !lockHideEnabled,
        run: () => session.setElementVisibility(singleEl.id, true),
      })
    } else {
      list.push({
        id: 'hide',
        label: 'Ocultar',
        disabled: !lockHideEnabled,
        run: () => {
          if (!singleEl) return
          session.setElementVisibility(singleEl.id, false)
        },
      })
    }

    return list
  }, [
    actionCaps,
    arrangeEnabled,
    compositionCaps,
    lockHideEnabled,
    session,
    singleEl,
    snap.canRedo,
    snap.canUndo,
    snap.selectedIds.length,
  ])

  useEffect(() => {
    const onContext = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null
      if (!target?.closest(CANVAS_SELECTOR)) return
      event.preventDefault()
      setMenuSize({
        width: MENU_FALLBACK_SIZE.width,
        height: MENU_FALLBACK_SIZE.height,
      })
      setRawPos({ x: event.clientX, y: event.clientY })
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMenu()
    }

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (menuRef.current?.contains(target)) return
      closeMenu()
    }

    const onScroll = () => closeMenu()

    window.addEventListener('contextmenu', onContext)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      window.removeEventListener('contextmenu', onContext)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [])

  // Pan / zoom dismiss via existing snapshot — no new event infrastructure.
  useEffect(() => {
    if (!rawPos) return
    closeMenu()
    // Viewport motion while open only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap.viewport.zoom, snap.viewport.panX, snap.viewport.panY])

  // Selection change dismiss while open.
  const selectionKey = snap.selectedIds.join('\0')
  useEffect(() => {
    if (!rawPos) return
    closeMenu()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectionKey])

  useLayoutEffect(() => {
    const el = menuRef.current
    if (!el || !rawPos) return
    const rect = el.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0) {
      setMenuSize({ width: rect.width, height: rect.height })
    }
  }, [rawPos, items])

  const position = useMemo(() => {
    if (!rawPos) return null
    return clampContextMenuPosition(
      rawPos.x,
      rawPos.y,
      menuSize.width,
      menuSize.height,
      typeof window !== 'undefined' ? window.innerWidth : menuSize.width,
      typeof window !== 'undefined' ? window.innerHeight : menuSize.height,
    )
  }, [rawPos, menuSize])

  return (
    <>
      <span data-testid="context-menu-host" hidden aria-hidden="true" />
      {position ? (
        <div
          ref={menuRef}
          className="eko-context-menu"
          data-testid="context-menu"
          role="menu"
          style={{ left: position.x, top: position.y }}
        >
          {items.map((item) => (
            <div key={item.id}>
              {item.separatorBefore ? (
                <div className="eko-context-menu__separator" role="separator" />
              ) : null}
              <button
                type="button"
                role="menuitem"
                className="eko-context-menu__item"
                data-testid={`context-menu-${item.id}`}
                disabled={item.disabled}
                onClick={() => {
                  if (item.disabled) return
                  item.run()
                  closeMenu()
                }}
              >
                <span>{item.label}</span>
                {item.shortcut ? (
                  <span className="eko-context-menu__shortcut">{item.shortcut}</span>
                ) : null}
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </>
  )
}
