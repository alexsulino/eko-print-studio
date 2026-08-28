/**
 * Minimal self-contained fixtures for P0-B capability / toolbar tests.
 * No Author unlock, Equalize kit, or Templates.
 */
import { normalizeDocument } from '@/core/document/normalizeDocument'
import { createEmptyDocument, defaultPermissions } from '@/core/document/createDocument'
import { historyEngine } from '@/core/history/HistoryEngine'
import { useEditorStore } from '@/store/editorStore'
import { DEFAULT_INTERACTION_STATE } from '@/types/interaction'
import type { EkoDocument } from '@/types/document'
import type {
  ElementTransform,
  EkoElement,
  GroupElement,
  GroupStackLayout,
  TextElement,
} from '@/types/element'

export function baseTransform(
  x: number,
  y: number,
  width: number,
  height: number,
): ElementTransform {
  return { x, y, width, height, rotation: 0, scaleX: 1, scaleY: 1 }
}

export function textEl(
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

export function groupEl(
  id: string,
  childIds: string[],
  transform: ElementTransform,
  stack?: GroupStackLayout,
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
    properties: { childIds, ...(stack ? { stack } : {}) },
  }
}

export function wireParents(elements: EkoElement[]): EkoElement[] {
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

export function editableDoc(elements: EkoElement[]): EkoDocument {
  return normalizeDocument(
    createEmptyDocument({
      type: 'session',
      canvas: { width: 400, height: 400, unit: 'px', dpi: 72, backgroundColor: '#fff' },
      permissions: defaultPermissions({ lockMaster: false, canEdit: true, canAddElements: true }),
      elements: wireParents(elements),
    }),
  )
}

/** Unlocked Template Master — Author editing context (not Creator session). */
export function authorMasterDoc(elements: EkoElement[]): EkoDocument {
  return normalizeDocument(
    createEmptyDocument({
      type: 'template',
      canvas: { width: 400, height: 400, unit: 'px', dpi: 72, backgroundColor: '#fff' },
      permissions: defaultPermissions({ lockMaster: false, canEdit: true, canAddElements: true }),
      elements: wireParents(elements),
    }),
  )
}

export function legacyThreeElements() {
  return editableDoc([
    textEl('a', baseTransform(5, 5, 40, 12), { zIndex: 3 }),
    textEl('b', baseTransform(80, 20, 10, 30), { zIndex: 2 }),
    textEl('c', baseTransform(160, 40, 25, 18), { zIndex: 1 }),
  ])
}

export function stackVerticalStartDoc() {
  return editableDoc([
    groupEl('g', ['a', 'b', 'c'], baseTransform(0, 0, 120, 120), {
      mode: 'vertical',
      gap: 10,
      alignment: 'start',
    }),
    textEl('a', baseTransform(10, 0, 40, 20), { zIndex: 3 }),
    textEl('b', baseTransform(20, 30, 20, 35), { zIndex: 2 }),
    textEl('c', baseTransform(5, 60, 30, 20), { zIndex: 1 }),
  ])
}

export function stackHorizontalCenterPartialDoc() {
  return editableDoc([
    groupEl('g', ['a', 'b', 'c'], baseTransform(0, 0, 200, 60), {
      mode: 'horizontal',
      gap: 10,
      alignment: 'center',
    }),
    textEl('a', baseTransform(0, 0, 40, 30), { zIndex: 3 }),
    textEl('b', baseTransform(100, 40, 20, 20), { zIndex: 2 }),
    textEl('c', baseTransform(200, 10, 40, 25), { zIndex: 1 }),
  ])
}

export function multiStackDoc() {
  return editableDoc([
    groupEl('g1', ['a', 'a2'], baseTransform(0, 0, 100, 80), {
      mode: 'vertical',
      gap: 10,
      alignment: 'start',
    }),
    textEl('a', baseTransform(0, 0, 40, 20), { zIndex: 2 }),
    textEl('a2', baseTransform(50, 40, 20, 20), { zIndex: 1 }),
    groupEl('g2', ['b', 'b2'], baseTransform(200, 0, 100, 80), {
      mode: 'vertical',
      gap: 10,
      alignment: 'start',
    }),
    textEl('b', baseTransform(200, 0, 60, 20), { zIndex: 2 }),
    textEl('b2', baseTransform(260, 40, 30, 20), { zIndex: 1 }),
  ])
}

export function mixedStackLegacyDoc() {
  return editableDoc([
    groupEl('g', ['a'], baseTransform(0, 0, 80, 80), {
      mode: 'vertical',
      gap: 10,
      alignment: 'start',
    }),
    textEl('a', baseTransform(0, 0, 40, 20)),
    textEl('x', baseTransform(200, 200, 10, 10)),
  ])
}

export function load(doc: EkoDocument) {
  historyEngine.clear()
  useEditorStore.setState({
    document: normalizeDocument(doc),
    selectedIds: [],
    selectedId: null,
    lastError: null,
    interaction: { ...DEFAULT_INTERACTION_STATE },
  })
}
