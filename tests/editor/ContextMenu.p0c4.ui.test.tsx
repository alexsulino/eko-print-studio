/**
 * P0-C.4 — ContextMenuHost: single host, session ops, fail-closed gates.
 */
// @vitest-environment jsdom
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clampContextMenuPosition,
  ContextMenuHost,
} from '@/ui/components/ContextMenu'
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
  multiStackDoc,
  textEl,
} from './floatingToolbarP0cFixtures'

function mountHost(extra?: ReactNode): { container: HTMLDivElement; root: Root } {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  act(() => {
    root.render(
      <EditorProvider>
        <div
          data-eko-canvas
          data-testid="creator-canvas"
          className="eko-editor-layout__canvas"
        >
          creator
        </div>
        <div
          data-eko-canvas
          data-testid="author-canvas"
          className="eko-editor-layout__canvas"
        >
          author
        </div>
        {extra}
        <ContextMenuHost />
      </EditorProvider>,
    )
  })
  return { container, root }
}

function openMenu(target: Element, clientX = 120, clientY = 160) {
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

function btn(container: HTMLDivElement, id: string) {
  return container.querySelector(
    `[data-testid="context-menu-${id}"]`,
  ) as HTMLButtonElement | null
}

describe('P0-C.4 — ContextMenuHost', () => {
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

  describe('mounting / single host', () => {
    it('opens from Creator canvas with a single host marker', () => {
      const mounted = mountHost()
      root = mounted.root
      container = mounted.container

      expect(container.querySelectorAll('[data-testid="context-menu-host"]')).toHaveLength(1)
      openMenu(container.querySelector('[data-testid="creator-canvas"]')!)
      expect(container.querySelector('[data-testid="context-menu"]')).toBeTruthy()
    })

    it('opens from second canvas node with the same single host', () => {
      const mounted = mountHost()
      root = mounted.root
      container = mounted.container

      openMenu(container.querySelector('[data-testid="author-canvas"]')!)
      expect(container.querySelector('[data-testid="context-menu"]')).toBeTruthy()
      expect(container.querySelectorAll('[data-testid="context-menu-host"]')).toHaveLength(1)
    })

    it('does not open outside canvas', () => {
      const mounted = mountHost(<button data-testid="outside">x</button>)
      root = mounted.root
      container = mounted.container

      openMenu(container.querySelector('[data-testid="outside"]')!)
      expect(container.querySelector('[data-testid="context-menu"]')).toBeNull()
    })

    it('unmount cleans window listeners (no accumulation)', () => {
      const addSpy = vi.spyOn(window, 'addEventListener')
      const removeSpy = vi.spyOn(window, 'removeEventListener')

      const mounted = mountHost()
      root = mounted.root
      container = mounted.container

      expect(addSpy.mock.calls.filter((c) => c[0] === 'contextmenu')).toHaveLength(1)

      act(() => {
        root?.unmount()
      })
      root = null
      expect(removeSpy.mock.calls.filter((c) => c[0] === 'contextmenu')).toHaveLength(1)

      addSpy.mockRestore()
      removeSpy.mockRestore()

      const remounted = mountHost()
      root = remounted.root
      container = remounted.container
      openMenu(container.querySelector('[data-testid="creator-canvas"]')!)
      expect(container.querySelector('[data-testid="context-menu"]')).toBeTruthy()
    })
  })

  describe('coordinates', () => {
    it('clampContextMenuPosition keeps menu inside viewport edges', () => {
      expect(clampContextMenuPosition(10, 10, 200, 100, 800, 600)).toEqual({ x: 10, y: 10 })
      expect(clampContextMenuPosition(750, 100, 200, 100, 800, 600)).toEqual({ x: 600, y: 100 })
      expect(clampContextMenuPosition(100, 580, 200, 100, 800, 600)).toEqual({ x: 100, y: 500 })
      expect(clampContextMenuPosition(790, 590, 200, 100, 800, 600)).toEqual({ x: 600, y: 500 })
    })

    it('applies clamped left/top on open near bottom-right', () => {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 800 })
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 600 })

      const mounted = mountHost()
      root = mounted.root
      container = mounted.container
      openMenu(container.querySelector('[data-testid="creator-canvas"]')!, 780, 580)

      const menu = container.querySelector('[data-testid="context-menu"]') as HTMLElement
      expect(menu).toBeTruthy()
      const left = Number.parseFloat(menu.style.left)
      const top = Number.parseFloat(menu.style.top)
      expect(left).toBeGreaterThanOrEqual(0)
      expect(top).toBeGreaterThanOrEqual(0)
      expect(left).toBeLessThanOrEqual(800)
      expect(top).toBeLessThanOrEqual(600)
    })
  })

  describe('dismiss', () => {
    it('Escape closes the menu', () => {
      const mounted = mountHost()
      root = mounted.root
      container = mounted.container
      openMenu(container.querySelector('[data-testid="creator-canvas"]')!)
      expect(container.querySelector('[data-testid="context-menu"]')).toBeTruthy()

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      })
      expect(container.querySelector('[data-testid="context-menu"]')).toBeNull()
    })

    it('outside pointerdown closes the menu', () => {
      const mounted = mountHost(<button data-testid="outside">x</button>)
      root = mounted.root
      container = mounted.container
      openMenu(container.querySelector('[data-testid="creator-canvas"]')!)

      act(() => {
        container!
          .querySelector('[data-testid="outside"]')!
          .dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
      })
      expect(container.querySelector('[data-testid="context-menu"]')).toBeNull()
    })

    it('scroll closes the menu', () => {
      const mounted = mountHost()
      root = mounted.root
      container = mounted.container
      openMenu(container.querySelector('[data-testid="creator-canvas"]')!)

      act(() => {
        window.dispatchEvent(new Event('scroll', { bubbles: true }))
      })
      expect(container.querySelector('[data-testid="context-menu"]')).toBeNull()
    })

    it('selection change closes the menu', () => {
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
      openMenu(container.querySelector('[data-testid="creator-canvas"]')!)
      expect(container.querySelector('[data-testid="context-menu"]')).toBeTruthy()
      act(() => {
        useEditorStore.getState().selectElements(['b'])
      })
      expect(container.querySelector('[data-testid="context-menu"]')).toBeNull()
    })
  })

  describe('actions + fail-closed', () => {
    it('legacy multi-select: Duplicate/Group/Align on; Arrange/Lock/Hide off; no Dist/Tidy/Equalize', () => {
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
      openMenu(container.querySelector('[data-testid="creator-canvas"]')!)

      expect(btn(container, 'duplicate')?.disabled).toBe(false)
      expect(btn(container, 'group')?.disabled).toBe(false)
      expect(btn(container, 'delete')?.disabled).toBe(false)
      expect(btn(container, 'ungroup')?.disabled).toBe(true)
      expect(btn(container, 'align-left')?.disabled).toBe(false)
      expect(btn(container, 'center-h')?.disabled).toBe(false)
      expect(btn(container, 'flip-h')).toBeTruthy()
      expect(btn(container, 'bring-forward')?.disabled).toBe(true)
      expect(btn(container, 'lock')?.disabled).toBe(true)
      expect(btn(container, 'hide')?.disabled).toBe(true)
      expect(btn(container, 'eq-w')).toBeNull()
      expect(btn(container, 'equalize')).toBeNull()
      expect(btn(container, 'distribute-h')).toBeNull()
      expect(btn(container, 'tidy')).toBeNull()
    })

    it('single selection enables Arrange / Lock / Hide / Flip / Center', () => {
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
      openMenu(container.querySelector('[data-testid="creator-canvas"]')!)

      expect(btn(container, 'bring-forward')?.disabled).toBe(false)
      expect(btn(container, 'bring-front')?.disabled).toBe(false)
      expect(btn(container, 'send-backward')?.disabled).toBe(false)
      expect(btn(container, 'send-back')?.disabled).toBe(false)
      expect(btn(container, 'lock')?.disabled).toBe(false)
      expect(btn(container, 'hide')?.disabled).toBe(false)
      expect(btn(container, 'flip-h')).toBeTruthy()
      expect(btn(container, 'center-h')?.disabled).toBe(false)
    })

    it('empty selection: mutating actions disabled; paste stays available', () => {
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
      openMenu(container.querySelector('[data-testid="creator-canvas"]')!)

      expect(btn(container, 'duplicate')?.disabled).toBe(true)
      expect(btn(container, 'delete')?.disabled).toBe(true)
      expect(btn(container, 'group')?.disabled).toBe(true)
      expect(btn(container, 'align-left')?.disabled).toBe(true)
      expect(btn(container, 'center-h')?.disabled).toBe(true)
      expect(btn(container, 'paste')?.disabled).toBe(false)
    })

    it('multi-stack: Align disabled via composition capabilities', () => {
      useEditorStore.setState({
        document: normalizeDocument(multiStackDoc()),
        selectedIds: [],
        selectedId: null,
      })
      const mounted = mountHost()
      root = mounted.root
      container = mounted.container

      act(() => {
        useEditorStore.getState().selectElements(['a', 'b'])
      })
      openMenu(container.querySelector('[data-testid="creator-canvas"]')!)
      expect(btn(container, 'align-left')?.disabled).toBe(true)
    })

    it('disabled Arrange click produces zero History', () => {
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
      openMenu(container.querySelector('[data-testid="creator-canvas"]')!)
      const el = btn(container, 'bring-forward')!
      expect(el.disabled).toBe(true)
      act(() => {
        el.click()
      })
      expect(historyEngine.canUndo()).toBe(false)
    })

    it('click Group dispatches session.groupSelected (History)', () => {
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
      openMenu(container.querySelector('[data-testid="creator-canvas"]')!)

      expect(historyEngine.canUndo()).toBe(false)
      act(() => {
        btn(container!, 'group')!.click()
      })
      expect(historyEngine.canUndo()).toBe(true)
      expect(useEditorStore.getState().document!.elements.some((el) => el.type === 'group')).toBe(
        true,
      )
    })

    it('click Align Left uses session.alignSelected (History)', () => {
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
      openMenu(container.querySelector('[data-testid="creator-canvas"]')!)
      expect(historyEngine.canUndo()).toBe(false)
      act(() => {
        btn(container!, 'align-left')!.click()
      })
      expect(historyEngine.canUndo()).toBe(true)
    })

    it('click Center H uses session.centerSelectedHorizontally (History)', () => {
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
      openMenu(container.querySelector('[data-testid="creator-canvas"]')!)
      expect(historyEngine.canUndo()).toBe(false)
      act(() => {
        btn(container!, 'center-h')!.click()
      })
      expect(historyEngine.canUndo()).toBe(true)
    })

    it('click Flip H uses session.flipSelected (History)', () => {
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
      openMenu(container.querySelector('[data-testid="creator-canvas"]')!)
      act(() => {
        btn(container!, 'flip-h')!.click()
      })
      expect(
        useEditorStore.getState().document!.elements.find((el) => el.id === 'a')!.transform.scaleX,
      ).toBe(-1)
      expect(historyEngine.canUndo()).toBe(true)
    })

    it('Ungroup enabled for single group selection', () => {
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
      const mounted = mountHost()
      root = mounted.root
      container = mounted.container

      act(() => {
        useEditorStore.getState().selectElements(['g'])
      })
      openMenu(container.querySelector('[data-testid="creator-canvas"]')!)
      expect(btn(container, 'ungroup')?.disabled).toBe(false)
      expect(btn(container, 'group')?.disabled).toBe(true)
    })
  })
})
