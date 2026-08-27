/**
 * P0-C.2 — FloatingToolbar UI wires resolved actions to session.
 */
// @vitest-environment jsdom
import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FloatingToolbar } from '@/ui/components/FloatingToolbar'
import {
  SelectionScreenBoundsProvider,
  useOptionalSelectionScreenBoundsBridge,
} from '@/editor/canvas/SelectionScreenBoundsContext'
import { screenRectFromXYWH } from '@/editor/canvas/floatingToolbarPlacement'
import { EditorProvider } from '@/sdk/react/EditorProvider'
import { registerBuiltins } from '@/core/registry/registerBuiltins'
import { historyEngine } from '@/core/history/HistoryEngine'
import { normalizeDocument } from '@/core/document/normalizeDocument'
import { useEditorStore } from '@/store/editorStore'
import { DEFAULT_INTERACTION_STATE } from '@/types/interaction'
import {
  authorDoc,
  baseTransform,
  groupEl,
  legacyThreeElements,
  textEl,
} from './floatingToolbarP0cFixtures'

function BridgePublisher() {
  const bridge = useOptionalSelectionScreenBoundsBridge()
  useEffect(() => {
    bridge?.publish({
      selection: screenRectFromXYWH(100, 100, 80, 40),
      hostWidth: 800,
      hostHeight: 600,
    })
  }, [bridge])
  return null
}

function mountToolbar(): { container: HTMLDivElement; root: Root } {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  act(() => {
    root.render(
      <EditorProvider>
        <SelectionScreenBoundsProvider>
          <BridgePublisher />
          <FloatingToolbar />
        </SelectionScreenBoundsProvider>
      </EditorProvider>,
    )
  })
  return { container, root }
}

function btn(container: HTMLDivElement, id: string) {
  return container.querySelector(
    `[data-testid="floating-toolbar-${id}"]`,
  ) as HTMLButtonElement | null
}

describe('P0-C.2 — FloatingToolbar UI actions', () => {
  let root: Root | null = null
  let container: HTMLDivElement | null = null

  beforeEach(() => {
    registerBuiltins()
    historyEngine.clear()
    useEditorStore.setState({
      document: null,
      selectedIds: [],
      selectedId: null,
      lastError: null,
      interaction: { ...DEFAULT_INTERACTION_STATE },
    })
  })

  afterEach(() => {
    act(() => {
      root?.unmount()
    })
    container?.remove()
    root = null
    container = null
  })

  it('multi selection shows Duplicate, Group, Delete (not Ungroup)', () => {
    useEditorStore.setState({
      document: normalizeDocument(legacyThreeElements()),
      selectedIds: [],
      selectedId: null,
    })
    const mounted = mountToolbar()
    root = mounted.root
    container = mounted.container

    act(() => {
      useEditorStore.getState().selectElements(['a', 'b'])
    })

    expect(btn(container, 'duplicate')).toBeTruthy()
    expect(btn(container, 'group')).toBeTruthy()
    expect(btn(container, 'delete')).toBeTruthy()
    expect(btn(container, 'ungroup')).toBeNull()
  })

  it('single group shows Ungroup, not Group', () => {
    const doc = authorDoc([
      groupEl('g', ['a', 'b'], baseTransform(0, 0, 100, 80)),
      textEl('a', baseTransform(0, 0, 40, 20)),
      textEl('b', baseTransform(50, 0, 40, 20)),
    ])
    useEditorStore.setState({
      document: normalizeDocument(doc),
      selectedIds: [],
      selectedId: null,
    })
    const mounted = mountToolbar()
    root = mounted.root
    container = mounted.container

    act(() => {
      useEditorStore.getState().selectElements(['g'])
    })

    expect(btn(container, 'ungroup')).toBeTruthy()
    expect(btn(container, 'group')).toBeNull()
    expect(btn(container, 'duplicate')).toBeTruthy()
    expect(btn(container, 'delete')).toBeTruthy()
  })

  it('click Group dispatches session groupSelected (History)', () => {
    useEditorStore.setState({
      document: normalizeDocument(legacyThreeElements()),
      selectedIds: [],
      selectedId: null,
    })
    const mounted = mountToolbar()
    root = mounted.root
    container = mounted.container

    act(() => {
      useEditorStore.getState().selectElements(['a', 'b'])
    })

    expect(historyEngine.canUndo()).toBe(false)
    act(() => {
      btn(container!, 'group')!.click()
    })
    expect(historyEngine.canUndo()).toBe(true)
    expect(useEditorStore.getState().document!.elements.some((el) => el.type === 'group')).toBe(
      true,
    )
  })

  it('click Ungroup dispatches session ungroupSelected', () => {
    const doc = authorDoc([
      groupEl('g', ['a', 'b'], baseTransform(0, 0, 100, 80)),
      textEl('a', baseTransform(0, 0, 40, 20)),
      textEl('b', baseTransform(50, 0, 40, 20)),
    ])
    useEditorStore.setState({
      document: normalizeDocument(doc),
      selectedIds: [],
      selectedId: null,
    })
    const mounted = mountToolbar()
    root = mounted.root
    container = mounted.container

    act(() => {
      useEditorStore.getState().selectElements(['g'])
    })
    act(() => {
      btn(container!, 'ungroup')!.click()
    })
    expect(useEditorStore.getState().document!.elements.some((el) => el.id === 'g')).toBe(false)
  })
})
