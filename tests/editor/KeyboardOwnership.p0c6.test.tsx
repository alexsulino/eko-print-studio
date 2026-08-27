/**
 * P0-C.6 — Single keyboard owner at CreatorApp; CanvasEditor must not bind global shortcuts.
 */
// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { StrictMode, act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CanvasEditor } from '@/components/CanvasEditor/CanvasEditor'
import { TextEditOverlay } from '@/editor/canvas/TextEditOverlay'
import { historyEngine } from '@/core/history/HistoryEngine'
import { registerBuiltins } from '@/core/registry/registerBuiltins'
import { useKeyboardEngine } from '@/hooks/useKeyboardEngine'
import { ContextMenuHost } from '@/ui/components/ContextMenu'
import { EditorProvider, useEditorSnapshot } from '@/sdk/react/EditorProvider'
import { useEditorStore } from '@/store/editorStore'
import { DEFAULT_INTERACTION_STATE } from '@/types/interaction'
import type { TextElement } from '@/types/element'
import {
  baseTransform,
  legacyThreeElements,
  load,
  nestedOuterSiblingDoc,
  textEl,
} from './floatingToolbarP0cFixtures'

vi.mock('@/components/CanvasEditor/CanvasEditor', () => ({
  CanvasEditor: () => <div data-testid="canvas-editor-instance" />,
}))

/** Mirrors CreatorApp keyboard ownership — isolates editor listener count from ContextMenuHost. */
function CreatorKeyboardHarness({ dualCanvas = false }: { dualCanvas?: boolean }) {
  const snap = useEditorSnapshot()
  useKeyboardEngine(Boolean(snap.document))

  return (
    <>
      <CanvasEditor />
      {dualCanvas ? <CanvasEditor /> : null}
    </>
  )
}

function NoDocumentKeyboardHarness() {
  useKeyboardEngine(false)
  return <div data-testid="no-doc-harness" />
}

function trackWindowKeydownRegistrations() {
  const origAdd = window.addEventListener.bind(window)
  const origRemove = window.removeEventListener.bind(window)
  let keydownCount = 0

  const addSpy = vi.spyOn(window, 'addEventListener').mockImplementation((type, listener, options) => {
    if (type === 'keydown') keydownCount += 1
    return origAdd(type, listener, options)
  })
  const removeSpy = vi.spyOn(window, 'removeEventListener').mockImplementation((type, listener, options) => {
    if (type === 'keydown') keydownCount -= 1
    return origRemove(type, listener, options)
  })

  return {
    get keydownCount() {
      return keydownCount
    },
    restore() {
      addSpy.mockRestore()
      removeSpy.mockRestore()
    },
  }
}

function mountTree(ui: ReactNode): { container: HTMLDivElement; root: Root } {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  act(() => {
    root.render(<EditorProvider>{ui}</EditorProvider>)
  })
  return { container, root }
}

function fireKey(
  key: string,
  init: Partial<KeyboardEventInit> = {},
  target: EventTarget | null = null,
) {
  act(() => {
    const event = new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
      ...init,
    })
    if (target) {
      Object.defineProperty(event, 'target', { value: target, configurable: true })
    }
    window.dispatchEvent(event)
  })
}

function elementCount() {
  return useEditorStore.getState().document!.elements.length
}

function openContextMenu(target: Element, clientX = 120, clientY = 160) {
  act(() => {
    target.dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX,
        clientY,
      }),
    )
  })
}

describe('P0-C.6 — keyboard ownership', () => {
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
    vi.restoreAllMocks()
  })

  describe('architectural guard — no second owner in CanvasEditor', () => {
    it('CanvasEditor source must not import or call useKeyboardEngine', () => {
      const src = readFileSync(
        resolve(process.cwd(), 'src/components/CanvasEditor/CanvasEditor.tsx'),
        'utf8',
      )
      expect(src).not.toMatch(/useKeyboardEngine/)
    })

    it('CreatorApp binds useKeyboardEngine(Boolean(snap.document))', () => {
      const src = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8')
      expect(src).toMatch(
        /function CreatorApp\(\)[\s\S]*useKeyboardEngine\(Boolean\(snap\.document\)\)/,
      )
    })
  })

  describe('ownership cardinality', () => {
    it('with document present registers exactly one editor keydown listener', () => {
      load(legacyThreeElements())

      const tracker = trackWindowKeydownRegistrations()
      const mounted = mountTree(<CreatorKeyboardHarness />)
      root = mounted.root
      container = mounted.container

      expect(tracker.keydownCount).toBe(1)
      expect(container.querySelectorAll('[data-testid="canvas-editor-instance"]')).toHaveLength(1)

      tracker.restore()
    })

    it('without document registers zero editor keydown listeners', () => {
      const tracker = trackWindowKeydownRegistrations()
      const mounted = mountTree(<NoDocumentKeyboardHarness />)
      root = mounted.root
      container = mounted.container

      expect(tracker.keydownCount).toBe(0)

      fireKey('d', { ctrlKey: true })
      expect(useEditorStore.getState().document).toBeNull()
      expect(historyEngine.canUndo()).toBe(false)

      tracker.restore()
    })

    it('two CanvasEditor instances without App owner register zero listeners', () => {
      load(legacyThreeElements())

      const tracker = trackWindowKeydownRegistrations()
      const mounted = mountTree(
        <>
          <CanvasEditor />
          <CanvasEditor />
        </>,
      )
      root = mounted.root
      container = mounted.container

      expect(tracker.keydownCount).toBe(0)
      expect(container.querySelectorAll('[data-testid="canvas-editor-instance"]')).toHaveLength(2)

      tracker.restore()
    })

    it('dual CanvasEditor with App owner still registers exactly one listener', () => {
      load(legacyThreeElements())

      const tracker = trackWindowKeydownRegistrations()
      const mounted = mountTree(<CreatorKeyboardHarness dualCanvas />)
      root = mounted.root
      container = mounted.container

      expect(tracker.keydownCount).toBe(1)
      expect(container.querySelectorAll('[data-testid="canvas-editor-instance"]')).toHaveLength(2)

      tracker.restore()
    })

    it('StrictMode stabilizes to exactly one editor keydown listener', () => {
      load(legacyThreeElements())

      const tracker = trackWindowKeydownRegistrations()
      const containerEl = document.createElement('div')
      document.body.appendChild(containerEl)
      const strictRoot = createRoot(containerEl)
      act(() => {
        strictRoot.render(
          <StrictMode>
            <EditorProvider>
              <CreatorKeyboardHarness />
            </EditorProvider>
          </StrictMode>,
        )
      })
      root = strictRoot
      container = containerEl

      expect(tracker.keydownCount).toBe(1)

      tracker.restore()
    })
  })

  describe('duplicate dispatch + history', () => {
    beforeEach(() => {
      load(legacyThreeElements())
    })

    it('Ctrl+D duplicates exactly once with one History entry', () => {
      const mounted = mountTree(<CreatorKeyboardHarness />)
      root = mounted.root
      container = mounted.container

      act(() => {
        useEditorStore.getState().selectElements(['a'])
      })

      const before = elementCount()
      historyEngine.clear()

      fireKey('d', { ctrlKey: true })

      expect(elementCount()).toBe(before + 1)
      expect(historyEngine.canUndo()).toBe(true)
    })

    it('Ctrl+Z after duplicate undoes exactly once', () => {
      const mounted = mountTree(<CreatorKeyboardHarness />)
      root = mounted.root
      container = mounted.container

      act(() => {
        useEditorStore.getState().selectElements(['a'])
      })

      const before = elementCount()
      historyEngine.clear()

      fireKey('d', { ctrlKey: true })
      expect(elementCount()).toBe(before + 1)

      fireKey('z', { ctrlKey: true })
      expect(elementCount()).toBe(before)
      expect(historyEngine.canUndo()).toBe(false)
    })

    it('Delete removes exactly once with one History entry', () => {
      const mounted = mountTree(<CreatorKeyboardHarness />)
      root = mounted.root
      container = mounted.container

      act(() => {
        useEditorStore.getState().selectElements(['a'])
      })

      const before = elementCount()
      historyEngine.clear()

      fireKey('Delete')

      expect(elementCount()).toBe(before - 1)
      expect(historyEngine.canUndo()).toBe(true)
      expect(useEditorStore.getState().document!.elements.find((el) => el.id === 'a')).toBeUndefined()
    })

    it('no selection + Delete produces zero History', () => {
      const mounted = mountTree(<CreatorKeyboardHarness />)
      root = mounted.root
      container = mounted.container

      historyEngine.clear()
      fireKey('Delete')
      expect(historyEngine.canUndo()).toBe(false)
    })

    it('no selection + Ctrl+D produces zero History', () => {
      const mounted = mountTree(<CreatorKeyboardHarness />)
      root = mounted.root
      container = mounted.container

      const before = elementCount()
      historyEngine.clear()
      fireKey('d', { ctrlKey: true })
      expect(elementCount()).toBe(before)
      expect(historyEngine.canUndo()).toBe(false)
    })
  })

  describe('focus safety', () => {
    beforeEach(() => {
      load(legacyThreeElements())
      const mounted = mountTree(<CreatorKeyboardHarness />)
      root = mounted.root
      container = mounted.container
    })

    it('INPUT focus blocks Ctrl+D', () => {
      const input = document.createElement('input')
      document.body.appendChild(input)
      input.focus()

      const before = elementCount()
      historyEngine.clear()
      fireKey('d', { ctrlKey: true }, input)

      expect(elementCount()).toBe(before)
      expect(historyEngine.canUndo()).toBe(false)
      input.remove()
    })

    it('TEXTAREA focus blocks Delete and Ctrl+D', () => {
      const textarea = document.createElement('textarea')
      document.body.appendChild(textarea)
      textarea.focus()

      const before = elementCount()
      historyEngine.clear()
      fireKey('Delete', {}, textarea)
      fireKey('d', { ctrlKey: true }, textarea)
      fireKey('ArrowRight', {}, textarea)

      expect(elementCount()).toBe(before)
      expect(historyEngine.canUndo()).toBe(false)
      textarea.remove()
    })

    it('SELECT focus blocks Ctrl+D', () => {
      const select = document.createElement('select')
      document.body.appendChild(select)
      select.focus()

      const before = elementCount()
      historyEngine.clear()
      fireKey('d', { ctrlKey: true }, select)

      expect(elementCount()).toBe(before)
      expect(historyEngine.canUndo()).toBe(false)
      select.remove()
    })

    it('contentEditable focus blocks Ctrl+D', () => {
      const editable = document.createElement('div')
      editable.contentEditable = 'true'
      document.body.appendChild(editable)
      editable.focus()

      const before = elementCount()
      historyEngine.clear()
      fireKey('d', { ctrlKey: true }, editable)

      expect(elementCount()).toBe(before)
      expect(historyEngine.canUndo()).toBe(false)
      editable.remove()
    })

    it('body/canvas focus allows Ctrl+D', () => {
      act(() => {
        useEditorStore.getState().selectElements(['a'])
      })

      const before = elementCount()
      historyEngine.clear()
      fireKey('d', { ctrlKey: true }, document.body)

      expect(elementCount()).toBe(before + 1)
      expect(historyEngine.canUndo()).toBe(true)
    })
  })

  describe('P0-A keyboard path', () => {
    it('Enter with group selected enters group exactly once', () => {
      const doc = nestedOuterSiblingDoc()
      load(doc)
      const mounted = mountTree(<CreatorKeyboardHarness />)
      root = mounted.root
      container = mounted.container

      act(() => {
        useEditorStore.getState().selectElements(['outer'])
      })

      fireKey('Enter')

      expect(useEditorStore.getState().interaction.activeGroupPath).toEqual(['outer'])
    })

    it('Escape in nested path exits one level per press', () => {
      const doc = nestedOuterSiblingDoc()
      load(doc)
      const mounted = mountTree(<CreatorKeyboardHarness />)
      root = mounted.root
      container = mounted.container

      act(() => {
        useEditorStore.getState().enterGroup('outer')
        useEditorStore.getState().enterGroup('inner')
      })
      expect(useEditorStore.getState().interaction.activeGroupPath).toEqual(['outer', 'inner'])

      fireKey('Escape')
      expect(useEditorStore.getState().interaction.activeGroupPath).toEqual(['outer'])

      fireKey('Escape')
      expect(useEditorStore.getState().interaction.activeGroupPath).toEqual([])
    })

    it('TextEditOverlay Enter/Escape do not trigger editor keyboard engine', () => {
      const doc = nestedOuterSiblingDoc()
      load(doc)
      const mounted = mountTree(
        <>
          <CreatorKeyboardHarness />
          <TextEditOverlayHarness />
        </>,
      )
      root = mounted.root
      container = mounted.container

      act(() => {
        useEditorStore.getState().selectElements(['outer'])
        useEditorStore.getState().enterGroup('outer')
      })

      const pathBefore = [...useEditorStore.getState().interaction.activeGroupPath]
      const textarea = container!.querySelector('[data-testid="text-edit-overlay"]') as HTMLTextAreaElement
      textarea.focus()

      fireKey('Enter', {}, textarea)
      expect(useEditorStore.getState().interaction.activeGroupPath).toEqual(pathBefore)

      fireKey('Escape', {}, textarea)
      expect(useEditorStore.getState().interaction.activeGroupPath).toEqual(pathBefore)
    })
  })

  describe('ContextMenu Escape arbitration', () => {
    function mountWithMenu() {
      const containerEl = document.createElement('div')
      document.body.appendChild(containerEl)
      const menuRoot = createRoot(containerEl)
      act(() => {
        menuRoot.render(
          <EditorProvider>
            <div
              data-eko-canvas
              data-testid="creator-canvas"
              className="eko-editor-layout__canvas"
            >
              canvas
            </div>
            <CreatorKeyboardHarness />
            <ContextMenuHost />
          </EditorProvider>,
        )
      })
      return { container: containerEl, root: menuRoot }
    }

    it('Escape with open ContextMenu closes menu without mutating group path or selection', () => {
      const doc = nestedOuterSiblingDoc()
      load(doc)
      const mounted = mountWithMenu()
      root = mounted.root
      container = mounted.container

      act(() => {
        useEditorStore.getState().enterGroup('outer')
        useEditorStore.getState().enterGroup('inner')
        useEditorStore.getState().selectElements(['leaf'])
      })

      const pathBefore = [...useEditorStore.getState().interaction.activeGroupPath]
      const selectionBefore = [...useEditorStore.getState().selectedIds]
      historyEngine.clear()

      openContextMenu(container!.querySelector('[data-testid="creator-canvas"]')!)
      expect(container!.querySelector('[data-testid="context-menu"]')).toBeTruthy()

      fireKey('Escape')

      expect(container!.querySelector('[data-testid="context-menu"]')).toBeNull()
      expect(useEditorStore.getState().interaction.activeGroupPath).toEqual(pathBefore)
      expect(useEditorStore.getState().selectedIds).toEqual(selectionBefore)
      expect(historyEngine.canUndo()).toBe(false)
    })

    it('Escape without ContextMenu preserves P0-A exit behavior', () => {
      const doc = nestedOuterSiblingDoc()
      load(doc)
      const mounted = mountWithMenu()
      root = mounted.root
      container = mounted.container

      act(() => {
        useEditorStore.getState().enterGroup('outer')
        useEditorStore.getState().enterGroup('inner')
      })

      fireKey('Escape')
      expect(useEditorStore.getState().interaction.activeGroupPath).toEqual(['outer'])
    })
  })
})

function TextEditOverlayHarness() {
  const element = textEl('edit-me', baseTransform(0, 0, 80, 20)) as TextElement
  return (
    <TextEditOverlay
      element={element}
      viewport={{ zoom: 1, panX: 0, panY: 0 }}
      onCommit={() => undefined}
      onCancel={() => undefined}
    />
  )
}
