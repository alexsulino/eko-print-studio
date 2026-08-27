/**
 * P0-A — Selection Correctness (marquee context + pointer drag-start).
 * Rebuild: BASE transform boxes only (no projected layout dependency).
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { normalizeDocument } from '@/core/document/normalizeDocument'
import { createEmptyDocument, defaultPermissions } from '@/core/document/createDocument'
import { historyEngine } from '@/core/history/HistoryEngine'
import { resolveCanvasSelection } from '@/editor/canvas'
import { SnappingEngine } from '@/core/snapping/SnappingEngine'
import {
  listSelectableElementIds,
  resolveContextualMarqueeSelection,
  resolvePointerDragStartSelection,
} from '@/core/selection/selectableElements'
import { sampleMasterTemplate } from '@/data/sampleDocuments'
import { useEditorStore } from '@/store/editorStore'
import { DEFAULT_INTERACTION_STATE, DEFAULT_SNAP_CONFIG } from '@/types/interaction'
import type { EkoDocument } from '@/types/document'
import type { ElementTransform, EkoElement, GroupElement, TextElement } from '@/types/element'

function baseTransform(
  x: number,
  y: number,
  width: number,
  height: number,
): ElementTransform {
  return { x, y, width, height, rotation: 0, scaleX: 1, scaleY: 1 }
}

function textEl(
  id: string,
  transform: ElementTransform,
  extra: Partial<TextElement> = {},
): TextElement {
  return {
    id,
    slug: id,
    type: 'text',
    category: 'customer',
    name: id,
    visible: true,
    locked: false,
    editable: true,
    zIndex: 1,
    transform,
    metadata: {},
    constraints: { selectable: true, move: true, resize: true, changeText: true },
    properties: { text: id, fontFamily: 'Montserrat', fontSize: 16, fill: '#111' },
    ...extra,
  }
}

function groupEl(
  id: string,
  childIds: string[],
  transform: ElementTransform,
): GroupElement {
  return {
    id,
    slug: id,
    type: 'group',
    category: 'customer',
    name: id,
    visible: true,
    locked: false,
    editable: true,
    zIndex: 0,
    transform,
    metadata: {},
    constraints: { selectable: true, move: true, resize: true },
    properties: {
      childIds,
    },
  }
}

function wireParents(elements: EkoElement[]): EkoElement[] {
  const parentByChild = new Map<string, string>()
  for (const el of elements) {
    if (el.type !== 'group') continue
    for (const childId of el.properties.childIds) parentByChild.set(childId, el.id)
  }
  return elements.map((el) => {
    const parentId = parentByChild.get(el.id)
    return parentId ? { ...el, parentId } : el
  })
}

function editableDoc(elements: EkoElement[]): EkoDocument {
  return normalizeDocument(
    createEmptyDocument({
      type: 'template',
      permissions: defaultPermissions({ lockMaster: false, canEdit: true, canAddElements: true }),
      elements: wireParents(elements),
    }),
  )
}

/** Nested: outer→[child, nested→[deep]], rootOutside, siblingOutside */
function nestedIsolationDoc() {
  return editableDoc([
    groupEl('outer', ['child', 'nested'], baseTransform(0, 0, 400, 300)),
    textEl('child', baseTransform(10, 10, 40, 20), { zIndex: 9 }),
    groupEl('nested', ['deep'], baseTransform(60, 10, 120, 80)),
    textEl('deep', baseTransform(70, 20, 40, 20), { zIndex: 7 }),
    textEl('rootOutside', baseTransform(500, 10, 40, 20), { zIndex: 6 }),
    textEl('siblingOutside', baseTransform(200, 200, 40, 20), { zIndex: 5 }),
  ])
}

function baseBoxes(doc: EkoDocument) {
  return doc.elements.map((el) => ({
    id: el.id,
    x: el.transform.x,
    y: el.transform.y,
    width: Math.abs(el.transform.width * el.transform.scaleX),
    height: Math.abs(el.transform.height * el.transform.scaleY),
  }))
}

function hugeMarquee() {
  return { x1: -1000, y1: -1000, x2: 2000, y2: 2000 }
}

function load(doc: EkoDocument) {
  historyEngine.clear()
  useEditorStore.setState({
    document: normalizeDocument(doc),
    selectedIds: [],
    selectedId: null,
    lastError: null,
    interaction: { ...DEFAULT_INTERACTION_STATE },
  })
}

describe('P0-A — Selection Correctness', () => {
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

  describe('Marquee', () => {
    it('M1: marquee at root selects only selectable elements (same pool as Ctrl+A)', () => {
      const doc = nestedIsolationDoc()
      const viaMarquee = resolveContextualMarqueeSelection(
        doc,
        [],
        baseBoxes(doc),
        hugeMarquee(),
        [],
        {},
      )
      const viaSelectAll = listSelectableElementIds(doc, [])
      expect(viaMarquee.sort()).toEqual([...viaSelectAll].sort())
      expect(viaMarquee).toContain('outer')
      expect(viaMarquee).toContain('rootOutside')
      expect(viaMarquee).toContain('deep')
    })

    it('M2: marquee inside activeGroupPath selects only that context', () => {
      const doc = nestedIsolationDoc()
      const next = resolveContextualMarqueeSelection(
        doc,
        ['outer'],
        baseBoxes(doc),
        hugeMarquee(),
        [],
        {},
      )
      expect(next.sort()).toEqual(['child', 'nested'].sort())
    })

    it('M3: element outside active group does not enter selection', () => {
      const doc = nestedIsolationDoc()
      const next = resolveContextualMarqueeSelection(
        doc,
        ['outer'],
        baseBoxes(doc),
        hugeMarquee(),
        [],
        {},
      )
      expect(next).not.toContain('rootOutside')
      expect(next).not.toContain('siblingOutside')
      expect(next).not.toContain('deep')
      expect(next).not.toContain('outer')
    })

    it('M4: nested group marquee does not leak to ancestor/sibling', () => {
      const doc = nestedIsolationDoc()
      const next = resolveContextualMarqueeSelection(
        doc,
        ['outer', 'nested'],
        baseBoxes(doc),
        hugeMarquee(),
        [],
        {},
      )
      expect(next).toEqual(['deep'])
      expect(next).not.toContain('child')
      expect(next).not.toContain('outer')
      expect(next).not.toContain('rootOutside')
    })

    it('M5: Ctrl+A and marquee produce compatible sets', () => {
      const doc = nestedIsolationDoc()
      load(doc)
      useEditorStore.getState().enterGroup('outer')
      useEditorStore.getState().selectAllSelectable()
      const ctrlA = [...useEditorStore.getState().selectedIds].sort()
      const marquee = resolveContextualMarqueeSelection(
        useEditorStore.getState().document!,
        useEditorStore.getState().interaction.activeGroupPath,
        baseBoxes(useEditorStore.getState().document!),
        hugeMarquee(),
        [],
        {},
      ).sort()
      expect(marquee).toEqual(ctrlA)
    })
  })

  describe('Pointer selection', () => {
    it('P1: click on unselected → selects (resolveCanvasSelection)', () => {
      expect(resolveCanvasSelection([], 'child', {})).toEqual(['child'])
    })

    it('P2: drag on unselected → selects in same gesture', () => {
      const doc = nestedIsolationDoc()
      expect(resolvePointerDragStartSelection(doc, [], [], 'rootOutside')).toEqual(['rootOutside'])
    })

    it('P3: drag on already selected → preserves selection', () => {
      const doc = nestedIsolationDoc()
      expect(resolvePointerDragStartSelection(doc, [], ['rootOutside'], 'rootOutside')).toEqual([
        'rootOutside',
      ])
    })

    it('P4: multi-selection → drag preserves selection', () => {
      const doc = nestedIsolationDoc()
      const current = ['rootOutside', 'siblingOutside']
      expect(resolvePointerDragStartSelection(doc, [], current, 'siblingOutside')).toEqual(current)
    })

    it('P5: invalid activeGroupPath target is not selected', () => {
      const doc = nestedIsolationDoc()
      expect(resolvePointerDragStartSelection(doc, ['outer'], [], 'rootOutside')).toEqual([])
      expect(listSelectableElementIds(doc, ['outer']).includes('rootOutside')).toBe(false)
    })

    it('P6: empty marquee / empty hit set does not invent invalid selection', () => {
      const doc = nestedIsolationDoc()
      const next = resolveContextualMarqueeSelection(
        doc,
        ['outer'],
        baseBoxes(doc),
        { x1: 900, y1: 900, x2: 910, y2: 910 },
        [],
        {},
      )
      expect(next).toEqual([])
    })
  })

  describe('Group / isolation', () => {
    it('G1: enterGroup → marquee is contextual', () => {
      const doc = nestedIsolationDoc()
      load(doc)
      expect(useEditorStore.getState().enterGroup('outer')).toBe(true)
      const next = resolveContextualMarqueeSelection(
        doc,
        useEditorStore.getState().interaction.activeGroupPath,
        baseBoxes(doc),
        hugeMarquee(),
        [],
        {},
      )
      expect(next.sort()).toEqual(['child', 'nested'].sort())
    })

    it('G2: nested group → marquee contextual', () => {
      const doc = nestedIsolationDoc()
      load(doc)
      useEditorStore.getState().enterGroup('outer')
      useEditorStore.getState().enterGroup('nested')
      expect(useEditorStore.getState().interaction.activeGroupPath).toEqual(['outer', 'nested'])
      const next = resolveContextualMarqueeSelection(
        doc,
        useEditorStore.getState().interaction.activeGroupPath,
        baseBoxes(doc),
        hugeMarquee(),
        [],
        {},
      )
      expect(next).toEqual(['deep'])
    })

    it('G3: exitGroup restores outer context for marquee', () => {
      const doc = nestedIsolationDoc()
      load(doc)
      useEditorStore.getState().enterGroup('outer')
      useEditorStore.getState().enterGroup('nested')
      expect(useEditorStore.getState().exitGroup()).toBe(true)
      expect(useEditorStore.getState().interaction.activeGroupPath).toEqual(['outer'])
      expect(useEditorStore.getState().selectedIds).toEqual(['nested'])
      const next = resolveContextualMarqueeSelection(
        useEditorStore.getState().document!,
        useEditorStore.getState().interaction.activeGroupPath,
        baseBoxes(useEditorStore.getState().document!),
        hugeMarquee(),
        [],
        {},
      )
      expect(next.sort()).toEqual(['child', 'nested'].sort())
    })
  })

  describe('Regression', () => {
    it('R1: marquee select → move updates BASE/History only (no selection history)', () => {
      const doc = nestedIsolationDoc()
      load(doc)
      const selected = resolveContextualMarqueeSelection(
        doc,
        [],
        baseBoxes(doc),
        { x1: 495, y1: 5, x2: 545, y2: 35 },
        [],
        {},
      )
      expect(selected).toEqual(['rootOutside'])
      useEditorStore.getState().selectElements(selected)
      expect(historyEngine.canUndo()).toBe(false)
      const beforeX = useEditorStore
        .getState()
        .document!.elements.find((e) => e.id === 'rootOutside')!.transform.x
      const structureBefore = useEditorStore
        .getState()
        .document!.elements.map((e) => ({ id: e.id, parentId: e.parentId, type: e.type }))
      useEditorStore.getState().moveElement('rootOutside', beforeX + 12, 10)
      expect(historyEngine.canUndo()).toBe(true)
      expect(
        useEditorStore.getState().document!.elements.find((e) => e.id === 'rootOutside')!.transform.x,
      ).toBe(beforeX + 12)
      useEditorStore.getState().undo()
      expect(
        useEditorStore.getState().document!.elements.find((e) => e.id === 'rootOutside')!.transform.x,
      ).toBe(beforeX)
      expect(
        useEditorStore.getState().document!.elements.map((e) => ({
          id: e.id,
          parentId: e.parentId,
          type: e.type,
        })),
      ).toEqual(structureBefore)
    })

    it('R2: snap still resolves with selected element (engine unchanged)', () => {
      const doc = nestedIsolationDoc()
      const el = doc.elements.find((e) => e.id === 'rootOutside')!
      const targets = SnappingEngine.collectTargets(doc, [], DEFAULT_SNAP_CONFIG)
      const result = SnappingEngine.snapBox(
        {
          id: el.id,
          x: 498,
          y: 8,
          width: 40,
          height: 20,
        },
        targets,
        DEFAULT_SNAP_CONFIG,
      )
      expect(typeof result.x).toBe('number')
      expect(typeof result.y).toBe('number')
    })

    it('R3: contextual marquee uses provided boxes and never invents out-of-context hits', () => {
      const doc = nestedIsolationDoc()
      const boxes = baseBoxes(doc)
      const deepBox = boxes.find((b) => b.id === 'deep')!
      const hitInsideOuter = resolveContextualMarqueeSelection(
        doc,
        ['outer'],
        boxes,
        {
          x1: deepBox.x,
          y1: deepBox.y,
          x2: deepBox.x + deepBox.width,
          y2: deepBox.y + deepBox.height,
        },
        [],
        {},
      )
      // `deep` is a grandchild — not a direct child of `outer`
      expect(hitInsideOuter).not.toContain('deep')
      expect(hitInsideOuter).not.toContain('rootOutside')
    })

    it('preserves click replace / ctrl toggle / shift add', () => {
      expect(resolveCanvasSelection(['a'], 'b', {})).toEqual(['b'])
      expect(resolveCanvasSelection(['a'], 'b', { ctrlKey: true })).toEqual(['a', 'b'])
      expect(resolveCanvasSelection(['a'], 'b', { shiftKey: true })).toEqual(['a', 'b'])
    })
  })

  describe('Enter / Escape path', () => {
    it('root Enter → nested Enter → Escape → Escape → root; Escape on root stays []', () => {
      const doc = nestedIsolationDoc()
      load(doc)
      expect(useEditorStore.getState().enterGroup('outer')).toBe(true)
      expect(useEditorStore.getState().interaction.activeGroupPath).toEqual(['outer'])
      expect(useEditorStore.getState().enterGroup('nested')).toBe(true)
      expect(useEditorStore.getState().interaction.activeGroupPath).toEqual(['outer', 'nested'])
      expect(useEditorStore.getState().exitGroup()).toBe(true)
      expect(useEditorStore.getState().interaction.activeGroupPath).toEqual(['outer'])
      expect(useEditorStore.getState().exitGroup()).toBe(true)
      expect(useEditorStore.getState().interaction.activeGroupPath).toEqual([])
      expect(useEditorStore.getState().exitGroup()).toBe(false)
      expect(useEditorStore.getState().interaction.activeGroupPath).toEqual([])
    })

    it('rejects enter of nonexistent / out-of-context group and does not duplicate leaf', () => {
      const doc = nestedIsolationDoc()
      load(doc)
      expect(useEditorStore.getState().enterGroup('missing')).toBe(false)
      expect(useEditorStore.getState().interaction.activeGroupPath).toEqual([])
      expect(useEditorStore.getState().enterGroup('outer')).toBe(true)
      expect(useEditorStore.getState().enterGroup('rootOutside')).toBe(false)
      expect(useEditorStore.getState().enterGroup('outer')).toBe(true)
      expect(useEditorStore.getState().interaction.activeGroupPath).toEqual(['outer'])
    })

    it('exitAllGroups returns to root in one step', () => {
      const doc = nestedIsolationDoc()
      load(doc)
      useEditorStore.getState().enterGroup('outer')
      useEditorStore.getState().enterGroup('nested')
      useEditorStore.getState().exitAllGroups()
      expect(useEditorStore.getState().interaction.activeGroupPath).toEqual([])
      expect(useEditorStore.getState().selectedIds).toEqual([])
    })
  })

  describe('Ctrl+A / cycle / store fail-closed', () => {
    it('Ctrl+A inside nested context is only leaf children', () => {
      const doc = nestedIsolationDoc()
      load(doc)
      useEditorStore.getState().enterGroup('outer')
      useEditorStore.getState().enterGroup('nested')
      useEditorStore.getState().selectAllSelectable()
      expect(useEditorStore.getState().selectedIds).toEqual(['deep'])
      expect(useEditorStore.getState().selectedIds).not.toContain('child')
      expect(useEditorStore.getState().selectedIds).not.toContain('rootOutside')
    })

    it('cycle never yields an out-of-context id', () => {
      const doc = nestedIsolationDoc()
      load(doc)
      useEditorStore.getState().enterGroup('outer')
      const seen = new Set<string>()
      for (let i = 0; i < 6; i++) {
        useEditorStore.getState().cycleSelection(1)
        for (const id of useEditorStore.getState().selectedIds) seen.add(id)
      }
      expect([...seen].sort()).toEqual(['child', 'nested'].sort())
      expect(seen.has('rootOutside')).toBe(false)
      expect(seen.has('deep')).toBe(false)
    })

    it('cycle with no candidates stays empty', () => {
      const doc = editableDoc([
        groupEl('empty', [], baseTransform(0, 0, 40, 40)),
      ])
      load(doc)
      expect(useEditorStore.getState().enterGroup('empty')).toBe(true)
      useEditorStore.getState().cycleSelection(1)
      expect(useEditorStore.getState().selectedIds).toEqual([])
    })

    it('selectElements / selectElement / toggleSelect reject out-of-context ids', () => {
      const doc = nestedIsolationDoc()
      load(doc)
      useEditorStore.getState().enterGroup('outer')
      useEditorStore.getState().selectElements(['rootOutside', 'child'])
      expect(useEditorStore.getState().selectedIds).toEqual(['child'])
      useEditorStore.getState().selectElement('rootOutside')
      expect(useEditorStore.getState().selectedIds).toEqual(['child'])
      useEditorStore.getState().toggleSelect('rootOutside')
      expect(useEditorStore.getState().selectedIds).toEqual(['child'])
    })

    it('invalid activeGroupPath leaf yields empty selectable universe', () => {
      const doc = nestedIsolationDoc()
      load(doc)
      useEditorStore.setState({
        interaction: {
          ...useEditorStore.getState().interaction,
          activeGroupPath: ['ghost'],
        },
      })
      expect(listSelectableElementIds(doc, ['ghost'])).toEqual([])
      useEditorStore.getState().selectAllSelectable()
      expect(useEditorStore.getState().selectedIds).toEqual([])
      useEditorStore.getState().selectElements(['rootOutside', 'child'])
      expect(useEditorStore.getState().selectedIds).toEqual([])
    })
  })

  describe('Performance', () => {
    function manyElements(n: number): EkoDocument {
      const elements: EkoElement[] = []
      for (let i = 0; i < n; i++) {
        const col = i % 40
        const row = Math.floor(i / 40)
        elements.push(textEl(`el_${i}`, baseTransform(col * 30, row * 30, 24, 16), { zIndex: i }))
      }
      return editableDoc(elements)
    }

    function timeMarquee(n: number): number {
      const doc = manyElements(n)
      const boxes = baseBoxes(doc)
      const t0 = performance.now()
      resolveContextualMarqueeSelection(doc, [], boxes, hugeMarquee(), [], {})
      return performance.now() - t0
    }

    it('marquee scales across 100 / 500 / 1000 without O(n²) blowup', () => {
      const t100 = timeMarquee(100)
      const t500 = timeMarquee(500)
      const t1000 = timeMarquee(1000)
      expect(t100).toBeLessThan(250)
      expect(t500).toBeLessThan(1000)
      expect(t1000).toBeLessThan(2500)
      // eslint-disable-next-line no-console
      console.info('[P0-A perf ms]', {
        t100: +t100.toFixed(2),
        t500: +t500.toFixed(2),
        t1000: +t1000.toFixed(2),
      })
    })
  })

  describe('Sample master non-regression hooks', () => {
    it('selectAllSelectable uses shared list helper on sample master', () => {
      const doc = normalizeDocument(structuredClone(sampleMasterTemplate))
      load(doc)
      useEditorStore.getState().selectAllSelectable()
      const fromStore = [...useEditorStore.getState().selectedIds].sort()
      const fromHelper = [...listSelectableElementIds(useEditorStore.getState().document!, [])].sort()
      expect(fromStore).toEqual(fromHelper)
    })
  })
})
