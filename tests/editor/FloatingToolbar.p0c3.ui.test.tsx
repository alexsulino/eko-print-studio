/**
 * P0-C.3 — FloatingToolbar composition Align + Center via resolveCompositionCapabilities.
 * Equalize / Distribute / Tidy must not appear on the floating surface.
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
import { resolveCompositionCapabilities } from '@/core/layout'
import { useEditorStore } from '@/store/editorStore'
import { DEFAULT_INTERACTION_STATE } from '@/types/interaction'
import {
  legacyThreeElements,
  multiStackDoc,
  stackVerticalStartDoc,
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

const ALIGN_IDS = [
  'align-left',
  'align-h-center',
  'align-right',
  'align-top',
  'align-v-center',
  'align-bottom',
] as const

describe('P0-C.3 — FloatingToolbar composition actions', () => {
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

  it('legacy multi-select: Align + Center match resolveCompositionCapabilities; no Equalize/Distribute/Tidy', () => {
    const doc = normalizeDocument(legacyThreeElements())
    useEditorStore.setState({
      document: doc,
      selectedIds: [],
      selectedId: null,
    })
    const mounted = mountToolbar()
    root = mounted.root
    container = mounted.container

    act(() => {
      useEditorStore.getState().selectElements(['a', 'b'])
    })

    const caps = resolveCompositionCapabilities(doc, ['a', 'b'], [])
    expect(caps.align.left).toBe(true)
    expect(caps.center.horizontal).toBe(true)

    for (const id of ALIGN_IDS) {
      expect(btn(container!, id)).toBeTruthy()
    }
    expect(btn(container!, 'center-h')).toBeTruthy()
    expect(btn(container!, 'center-v')).toBeTruthy()

    expect(btn(container!, 'eq-w')).toBeNull()
    expect(btn(container!, 'eq-h')).toBeNull()
    expect(btn(container!, 'dist-h')).toBeNull()
    expect(btn(container!, 'dist-v')).toBeNull()
    expect(btn(container!, 'tidy-h')).toBeNull()
    expect(btn(container!, 'tidy-v')).toBeNull()
    expect(btn(container!, 'space-h')).toBeNull()
  })

  it('pack-axis: only Align modes allowed by caps appear', () => {
    const doc = normalizeDocument(stackVerticalStartDoc())
    useEditorStore.setState({
      document: doc,
      selectedIds: [],
      selectedId: null,
    })
    const mounted = mountToolbar()
    root = mounted.root
    container = mounted.container

    act(() => {
      useEditorStore.getState().selectElements(['a', 'b', 'c'])
    })

    const caps = resolveCompositionCapabilities(doc, ['a', 'b', 'c'], [])
    expect(caps.align.left).toBe(true)
    expect(caps.align.top).toBe(false)

    expect(btn(container!, 'align-left')).toBeTruthy()
    expect(btn(container!, 'align-top')).toBeNull()
  })

  it('multi-stack: Align and Center hidden (fail-closed caps)', () => {
    const doc = normalizeDocument(multiStackDoc())
    useEditorStore.setState({
      document: doc,
      selectedIds: [],
      selectedId: null,
    })
    const mounted = mountToolbar()
    root = mounted.root
    container = mounted.container

    act(() => {
      useEditorStore.getState().selectElements(['a', 'b'])
    })

    const caps = resolveCompositionCapabilities(doc, ['a', 'b'], [])
    expect(caps.align.left).toBe(false)
    expect(caps.center.horizontal).toBe(false)

    for (const id of ALIGN_IDS) {
      expect(btn(container!, id)).toBeNull()
    }
    expect(btn(container!, 'center-h')).toBeNull()
    expect(btn(container!, 'center-v')).toBeNull()
  })

  it('partial stack: Align and Center hidden when caps fail-closed', () => {
    const doc = normalizeDocument(stackVerticalStartDoc())
    useEditorStore.setState({
      document: doc,
      selectedIds: [],
      selectedId: null,
    })
    const mounted = mountToolbar()
    root = mounted.root
    container = mounted.container

    act(() => {
      useEditorStore.getState().selectElements(['a', 'b'])
    })

    const caps = resolveCompositionCapabilities(doc, ['a', 'b'], [])
    expect(caps.align.left).toBe(false)
    expect(caps.center.horizontal).toBe(false)

    for (const id of ALIGN_IDS) {
      expect(btn(container!, id)).toBeNull()
    }
    expect(btn(container!, 'center-h')).toBeNull()
    expect(btn(container!, 'center-v')).toBeNull()
  })

  it('click Align Left dispatches session.alignSelected (History)', () => {
    const doc = normalizeDocument(legacyThreeElements())
    useEditorStore.setState({
      document: doc,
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
      btn(container!, 'align-left')!.click()
    })

    expect(historyEngine.canUndo()).toBe(true)
  })

  it('click Center H dispatches session.centerSelectedHorizontally', () => {
    const doc = normalizeDocument(legacyThreeElements())
    useEditorStore.setState({
      document: doc,
      selectedIds: [],
      selectedId: null,
    })
    const mounted = mountToolbar()
    root = mounted.root
    container = mounted.container

    act(() => {
      useEditorStore.getState().selectElements(['a'])
    })

    expect(btn(container!, 'center-h')).toBeTruthy()
    expect(historyEngine.canUndo()).toBe(false)

    act(() => {
      btn(container!, 'center-h')!.click()
    })

    expect(historyEngine.canUndo()).toBe(true)
  })
})
