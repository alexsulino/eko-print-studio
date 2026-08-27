/**
 * P0-C.5 — Arrange / Lock / Hide (gates, ON→EXECUTE, OFF→NO MUTATION, History).
 */
// @vitest-environment jsdom
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ContextMenuHost } from '@/ui/components/ContextMenu'
import { EditorProvider } from '@/sdk/react/EditorProvider'
import { registerBuiltins } from '@/core/registry/registerBuiltins'
import { historyEngine } from '@/core/history/HistoryEngine'
import { normalizeDocument } from '@/core/document/normalizeDocument'
import { createEmptyDocument, defaultPermissions } from '@/core/document/createDocument'
import { useEditorStore } from '@/store/editorStore'
import { editorSession } from '@/sdk/session/EditorSession'
import { DEFAULT_INTERACTION_STATE } from '@/types/interaction'
import {
  authorDoc,
  baseTransform,
  legacyThreeElements,
  nestedOuterSiblingDoc,
  textEl,
  wireParents,
} from './floatingToolbarP0cFixtures'

function mountHost(extra?: ReactNode): { container: HTMLDivElement; root: Root } {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  act(() => {
    root.render(
      <EditorProvider>
        <div data-eko-canvas data-testid="canvas" className="eko-editor-layout__canvas">
          canvas
        </div>
        {extra}
        <ContextMenuHost />
      </EditorProvider>,
    )
  })
  return { container, root }
}

function openMenu(container: HTMLDivElement, clientX = 120, clientY = 160) {
  act(() => {
    container.querySelector('[data-testid="canvas"]')!.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX, clientY }),
    )
  })
}

function btn(container: HTMLDivElement, id: string) {
  return container.querySelector(
    `[data-testid="context-menu-${id}"]`,
  ) as HTMLButtonElement | null
}

function customerSessionDoc(elements: ReturnType<typeof textEl>[]) {
  return normalizeDocument(
    createEmptyDocument({
      type: 'session',
      permissions: defaultPermissions({ canEdit: true }),
      elements: wireParents(elements),
    }),
  )
}

function zIndexMap() {
  const doc = useEditorStore.getState().document!
  return Object.fromEntries(doc.elements.map((el) => [el.id, el.zIndex]))
}

function snapDoc() {
  return structuredClone(useEditorStore.getState().document)
}

describe('P0-C.5 — Arrange / Lock / Hide', () => {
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

  describe('Arrange', () => {
    it('ON → EXECUTE: bring-forward mutates zIndex and pushes History', () => {
      useEditorStore.setState({
        document: normalizeDocument(legacyThreeElements()),
        selectedIds: [],
        selectedId: null,
      })
      const mounted = mountHost()
      root = mounted.root
      container = mounted.container

      // `c` is bottom (zIndex 1); `a` is already top so forward would no-op.
      act(() => {
        useEditorStore.getState().selectElements(['c'])
      })
      openMenu(container)
      expect(historyEngine.canUndo()).toBe(false)
      const beforeOrder = Object.entries(zIndexMap())
        .sort(([, za], [, zb]) => za - zb)
        .map(([id]) => id)
      act(() => {
        btn(container!, 'bring-forward')!.click()
      })
      expect(historyEngine.canUndo()).toBe(true)
      const afterOrder = Object.entries(zIndexMap())
        .sort(([, za], [, zb]) => za - zb)
        .map(([id]) => id)
      expect(afterOrder).not.toEqual(beforeOrder)
      expect(afterOrder.indexOf('c')).toBeGreaterThan(beforeOrder.indexOf('c'))
    })

    it('Arrange undo/redo restores z-order', () => {
      useEditorStore.setState({
        document: normalizeDocument(legacyThreeElements()),
        selectedIds: [],
        selectedId: null,
      })
      const mounted = mountHost()
      root = mounted.root
      container = mounted.container
      act(() => {
        useEditorStore.getState().selectElements(['c'])
      })
      openMenu(container)
      act(() => {
        btn(container!, 'bring-forward')!.click()
      })
      const after = snapDoc()
      useEditorStore.getState().undo()
      useEditorStore.getState().redo()
      expect(useEditorStore.getState().document).toEqual(after)
    })

    it('OFF multi → NO MUTATION', () => {
      useEditorStore.setState({
        document: normalizeDocument(legacyThreeElements()),
        selectedIds: [],
        selectedId: null,
      })
      const mounted = mountHost()
      root = mounted.root
      container = mounted.container

      act(() => {
        useEditorStore.getState().selectElements(['a', 'b'])
      })
      const beforeZ = zIndexMap()
      openMenu(container)
      expect(btn(container, 'bring-forward')?.disabled).toBe(true)
      expect(historyEngine.canUndo()).toBe(false)
      expect(zIndexMap()).toEqual(beforeZ)
    })

    it('OFF none → disabled', () => {
      useEditorStore.setState({
        document: normalizeDocument(legacyThreeElements()),
        selectedIds: [],
        selectedId: null,
      })
      const mounted = mountHost()
      root = mounted.root
      container = mounted.container

      act(() => {
        useEditorStore.getState().selectElements([])
      })
      openMenu(container)
      expect(btn(container, 'bring-forward')?.disabled).toBe(true)
    })

    it('single locked element: Arrange stays enabled (command allows z-order)', () => {
      const doc = authorDoc([
        textEl('a', baseTransform(0, 0, 40, 20), { zIndex: 1, locked: true }),
        textEl('b', baseTransform(50, 0, 40, 20), { zIndex: 2 }),
      ])
      useEditorStore.setState({
        document: normalizeDocument(doc),
        selectedIds: [],
        selectedId: null,
      })
      const mounted = mountHost()
      root = mounted.root
      container = mounted.container
      act(() => {
        useEditorStore.getState().selectElements(['a'])
      })
      openMenu(container)
      expect(btn(container, 'bring-forward')?.disabled).toBe(false)
    })

    it('boundary bring-to-front already top → ZERO History (façade no-op)', () => {
      const doc = authorDoc([
        textEl('a', baseTransform(0, 0, 40, 20), { zIndex: 0 }),
        textEl('b', baseTransform(50, 0, 40, 20), { zIndex: 1 }),
      ])
      useEditorStore.setState({
        document: normalizeDocument(doc),
        selectedIds: [],
        selectedId: null,
      })
      act(() => {
        useEditorStore.getState().selectElements(['b'])
      })
      historyEngine.clear()
      editorSession.bringToFrontSelected()
      expect(historyEngine.canUndo()).toBe(false)
    })
  })

  describe('Lock / Unlock', () => {
    it('ON Lock → EXECUTE + History', () => {
      useEditorStore.setState({
        document: normalizeDocument(legacyThreeElements()),
        selectedIds: [],
        selectedId: null,
      })
      const mounted = mountHost()
      root = mounted.root
      container = mounted.container

      act(() => {
        useEditorStore.getState().selectElements(['a'])
      })
      openMenu(container)
      expect(historyEngine.canUndo()).toBe(false)
      act(() => {
        btn(container!, 'lock')!.click()
      })
      expect(historyEngine.canUndo()).toBe(true)
      expect(useEditorStore.getState().document!.elements.find((el) => el.id === 'a')!.locked).toBe(
        true,
      )
    })

    it('ON Unlock → EXECUTE + History', () => {
      const doc = authorDoc([
        textEl('a', baseTransform(0, 0, 40, 20), { locked: true, editable: true }),
      ])
      useEditorStore.setState({
        document: normalizeDocument(doc),
        selectedIds: [],
        selectedId: null,
      })
      const mounted = mountHost()
      root = mounted.root
      container = mounted.container
      act(() => {
        useEditorStore.getState().selectElements(['a'])
      })
      openMenu(container)
      expect(btn(container, 'unlock')?.disabled).toBe(false)
      act(() => {
        btn(container!, 'unlock')!.click()
      })
      expect(useEditorStore.getState().document!.elements.find((el) => el.id === 'a')!.locked).toBe(
        false,
      )
      expect(historyEngine.canUndo()).toBe(true)
    })

    it('Lock undo/redo', () => {
      useEditorStore.setState({
        document: normalizeDocument(legacyThreeElements()),
        selectedIds: [],
        selectedId: null,
      })
      const mounted = mountHost()
      root = mounted.root
      container = mounted.container
      act(() => {
        useEditorStore.getState().selectElements(['a'])
      })
      openMenu(container)
      act(() => {
        btn(container!, 'lock')!.click()
      })
      const after = snapDoc()
      useEditorStore.getState().undo()
      expect(useEditorStore.getState().document!.elements.find((el) => el.id === 'a')!.locked).toBe(
        false,
      )
      useEditorStore.getState().redo()
      expect(useEditorStore.getState().document).toEqual(after)
    })

    it('already locked → ZERO History', () => {
      const doc = authorDoc([
        textEl('a', baseTransform(0, 0, 40, 20), { locked: true, editable: true }),
      ])
      useEditorStore.setState({
        document: normalizeDocument(doc),
        selectedIds: ['a'],
        selectedId: 'a',
      })
      historyEngine.clear()
      editorSession.setElementLocked('a', true)
      expect(historyEngine.canUndo()).toBe(false)
    })

    it('already unlocked → ZERO History', () => {
      useEditorStore.setState({
        document: normalizeDocument(legacyThreeElements()),
        selectedIds: ['a'],
        selectedId: 'a',
      })
      historyEngine.clear()
      editorSession.setElementLocked('a', false)
      expect(historyEngine.canUndo()).toBe(false)
    })

    it('OFF multi → disabled', () => {
      useEditorStore.setState({
        document: normalizeDocument(legacyThreeElements()),
        selectedIds: [],
        selectedId: null,
      })
      const mounted = mountHost()
      root = mounted.root
      container = mounted.container

      act(() => {
        useEditorStore.getState().selectElements(['a', 'b'])
      })
      openMenu(container)
      expect(btn(container, 'lock')?.disabled).toBe(true)
    })

    it('customer protected → Lock disabled', () => {
      const doc = customerSessionDoc([
        textEl('a', baseTransform(0, 0, 40, 20), {
          metadata: { protected: true },
          editable: true,
        }),
      ])
      useEditorStore.setState({
        document: doc,
        selectedIds: [],
        selectedId: null,
      })
      const mounted = mountHost()
      root = mounted.root
      container = mounted.container
      act(() => {
        useEditorStore.getState().selectElements(['a'])
      })
      openMenu(container)
      expect(btn(container, 'lock')?.disabled).toBe(true)
    })

    it('nested in-context → Lock enabled', () => {
      const doc = normalizeDocument(nestedOuterSiblingDoc())
      useEditorStore.setState({
        document: doc,
        selectedIds: [],
        selectedId: null,
        interaction: { ...DEFAULT_INTERACTION_STATE },
      })
      const mounted = mountHost()
      root = mounted.root
      container = mounted.container
      act(() => {
        useEditorStore.setState({
          interaction: {
            ...DEFAULT_INTERACTION_STATE,
            activeGroupPath: ['outer', 'inner'],
          },
        })
        useEditorStore.getState().selectElements(['leaf'])
      })
      openMenu(container)
      expect(btn(container, 'lock')?.disabled).toBe(false)
    })

    it('nested out-of-context → Lock disabled', () => {
      const doc = normalizeDocument(nestedOuterSiblingDoc())
      useEditorStore.setState({
        document: doc,
        selectedIds: [],
        selectedId: null,
        interaction: { ...DEFAULT_INTERACTION_STATE },
      })
      const mounted = mountHost()
      root = mounted.root
      container = mounted.container
      act(() => {
        useEditorStore.setState({
          interaction: {
            ...DEFAULT_INTERACTION_STATE,
            activeGroupPath: ['outer', 'inner'],
          },
        })
        useEditorStore.getState().selectElements(['sib'])
      })
      openMenu(container)
      expect(btn(container, 'lock')?.disabled).toBe(true)
    })
  })

  describe('Hide / Show', () => {
    it('ON Hide → EXECUTE + History', () => {
      useEditorStore.setState({
        document: normalizeDocument(legacyThreeElements()),
        selectedIds: [],
        selectedId: null,
      })
      const mounted = mountHost()
      root = mounted.root
      container = mounted.container

      act(() => {
        useEditorStore.getState().selectElements(['a'])
      })
      openMenu(container)
      act(() => {
        btn(container!, 'hide')!.click()
      })
      expect(
        useEditorStore.getState().document!.elements.find((el) => el.id === 'a')!.visible,
      ).toBe(false)
      expect(historyEngine.canUndo()).toBe(true)
    })

    it('ON Show → EXECUTE + History', () => {
      const doc = authorDoc([textEl('a', baseTransform(0, 0, 40, 20), { visible: false })])
      // Hidden elements are filtered by selectElements — set selection directly for Show path.
      useEditorStore.setState({
        document: normalizeDocument(doc),
        selectedIds: ['a'],
        selectedId: 'a',
      })
      const mounted = mountHost()
      root = mounted.root
      container = mounted.container
      act(() => {
        useEditorStore.setState({
          selectedIds: ['a'],
          selectedId: 'a',
        })
      })
      openMenu(container)
      expect(btn(container, 'show')?.disabled).toBe(false)
      act(() => {
        btn(container!, 'show')!.click()
      })
      expect(
        useEditorStore.getState().document!.elements.find((el) => el.id === 'a')!.visible,
      ).toBe(true)
      expect(historyEngine.canUndo()).toBe(true)
    })

    it('Hide undo/redo', () => {
      useEditorStore.setState({
        document: normalizeDocument(legacyThreeElements()),
        selectedIds: [],
        selectedId: null,
      })
      const mounted = mountHost()
      root = mounted.root
      container = mounted.container
      act(() => {
        useEditorStore.getState().selectElements(['a'])
      })
      openMenu(container)
      act(() => {
        btn(container!, 'hide')!.click()
      })
      const after = snapDoc()
      useEditorStore.getState().undo()
      expect(
        useEditorStore.getState().document!.elements.find((el) => el.id === 'a')!.visible,
      ).not.toBe(false)
      useEditorStore.getState().redo()
      expect(useEditorStore.getState().document).toEqual(after)
    })

    it('already hidden → ZERO History', () => {
      const doc = authorDoc([textEl('a', baseTransform(0, 0, 40, 20), { visible: false })])
      useEditorStore.setState({
        document: normalizeDocument(doc),
        selectedIds: ['a'],
        selectedId: 'a',
      })
      historyEngine.clear()
      editorSession.setElementVisibility('a', false)
      expect(historyEngine.canUndo()).toBe(false)
    })

    it('already visible → ZERO History', () => {
      useEditorStore.setState({
        document: normalizeDocument(legacyThreeElements()),
        selectedIds: ['a'],
        selectedId: 'a',
      })
      historyEngine.clear()
      editorSession.setElementVisibility('a', true)
      expect(historyEngine.canUndo()).toBe(false)
    })

    it('OFF multi → disabled', () => {
      useEditorStore.setState({
        document: normalizeDocument(legacyThreeElements()),
        selectedIds: [],
        selectedId: null,
      })
      const mounted = mountHost()
      root = mounted.root
      container = mounted.container

      act(() => {
        useEditorStore.getState().selectElements(['a', 'b'])
      })
      openMenu(container)
      expect(btn(container, 'hide')?.disabled).toBe(true)
    })

    it('customer protected → Hide disabled', () => {
      const doc = customerSessionDoc([
        textEl('a', baseTransform(0, 0, 40, 20), {
          metadata: { protected: true },
          editable: true,
        }),
      ])
      useEditorStore.setState({
        document: doc,
        selectedIds: [],
        selectedId: null,
      })
      const mounted = mountHost()
      root = mounted.root
      container = mounted.container
      act(() => {
        useEditorStore.getState().selectElements(['a'])
      })
      openMenu(container)
      expect(btn(container, 'hide')?.disabled).toBe(true)
    })
  })

  describe('same host / session', () => {
    it('single selection Arrange/Lock/Hide all enabled', () => {
      useEditorStore.setState({
        document: normalizeDocument(legacyThreeElements()),
        selectedIds: [],
        selectedId: null,
      })
      const mounted = mountHost()
      root = mounted.root
      container = mounted.container

      act(() => {
        useEditorStore.getState().selectElements(['a'])
      })
      openMenu(container)
      expect(btn(container, 'bring-forward')?.disabled).toBe(false)
      expect(btn(container, 'lock')?.disabled).toBe(false)
      expect(btn(container, 'hide')?.disabled).toBe(false)
    })
  })
})
