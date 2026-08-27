/**
 * P0-B — CompositionToolbar consumes capabilities (disabled + tooltip).
 * Equalize is DEFERRED — EQUALIZE-P (not present on this toolbar).
 */
// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { historyEngine } from '@/core/history/HistoryEngine'
import { CompositionToolbar } from '@/editor/composition/CompositionToolbar'
import { EditorProvider } from '@/sdk/react/EditorProvider'
import { useEditorStore } from '@/store/editorStore'
import { DEFAULT_INTERACTION_STATE } from '@/types/interaction'
import {
  load,
  legacyThreeElements,
  multiStackDoc,
  stackVerticalStartDoc,
} from './compositionP0bFixtures'

function mountToolbar(): { container: HTMLDivElement; root: Root } {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  act(() => {
    root.render(
      <EditorProvider>
        <CompositionToolbar />
      </EditorProvider>,
    )
  })
  return { container, root }
}

function btn(container: HTMLDivElement, id: string) {
  return container.querySelector(`[data-testid="composition-${id}"]`) as HTMLButtonElement | null
}

/**
 * Load + select while the toolbar is subscribed so EditorProvider's
 * module-level snapshot cache invalidates (setState before mount leaves a stale cache).
 */
function renderWithSelection(doc: Parameters<typeof load>[0], selectedIds: string[]) {
  load(doc)
  const mounted = mountToolbar()
  act(() => {
    useEditorStore.getState().selectElements(selectedIds)
  })
  return mounted
}

describe('P0-B — CompositionToolbar affordance sync', () => {
  let root: Root | null = null
  let container: HTMLDivElement | null = null

  beforeEach(() => {
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      cb(performance.now() + 1000)
      return 0
    }) as typeof requestAnimationFrame
    globalThis.cancelAnimationFrame = (() => {}) as typeof cancelAnimationFrame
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

  it('legacy: align/distribute enabled; Equalize control absent', () => {
    ;({ container, root } = renderWithSelection(legacyThreeElements(), ['a', 'b', 'c']))
    expect(btn(container!, 'align-left')!.disabled).toBe(false)
    expect(btn(container!, 'dist-h')!.disabled).toBe(false)
    expect(btn(container!, 'eq-w')).toBeNull()
    expect(btn(container!, 'eq-h')).toBeNull()
  })

  it('partial stack: align disabled with partial tooltip; center disabled', () => {
    ;({ container, root } = renderWithSelection(stackVerticalStartDoc(), ['a', 'b']))
    const align = btn(container!, 'align-left')!
    expect(align.disabled).toBe(true)
    expect(align.title).toMatch(/seleção parcial em stack/i)
    expect(btn(container!, 'center-trim-h')!.disabled).toBe(true)
    expect(btn(container!, 'center-trim-h')!.title).toMatch(/seleção parcial em stack/i)
  })

  it('pack-axis: vertical tidy/dist disabled; cross-axis may stay enabled', () => {
    ;({ container, root } = renderWithSelection(stackVerticalStartDoc(), ['a', 'b', 'c']))
    expect(btn(container!, 'align-left')!.disabled).toBe(false)
    expect(btn(container!, 'align-top')!.disabled).toBe(true)
    expect(btn(container!, 'align-top')!.title).toMatch(/eixo de empilhamento|pack/i)
    expect(btn(container!, 'dist-v')!.disabled).toBe(true)
    expect(btn(container!, 'dist-v')!.title).toMatch(/eixo de empilhamento|pack/i)
    expect(btn(container!, 'dist-h')!.disabled).toBe(false)
    expect(btn(container!, 'tidy-v')!.disabled).toBe(true)
  })

  it('multi-stack: align/distribute disabled with multi tooltip', () => {
    ;({ container, root } = renderWithSelection(multiStackDoc(), ['a', 'b']))
    expect(btn(container!, 'align-left')!.disabled).toBe(true)
    expect(btn(container!, 'align-left')!.title).toMatch(/múltiplos stacks/i)
    expect(btn(container!, 'dist-h')!.disabled).toBe(true)
  })

  it('toolbar reflects capability changes when selection changes', () => {
    load(stackVerticalStartDoc())
    ;({ container, root } = mountToolbar())
    act(() => {
      useEditorStore.getState().selectElements(['a', 'b', 'c'])
    })
    expect(btn(container!, 'align-left')!.disabled).toBe(false)
    act(() => {
      useEditorStore.getState().selectElements(['a', 'b'])
    })
    expect(btn(container!, 'align-left')!.disabled).toBe(true)
  })
})
