/**
 * P0-C.2 — Floating toolbar core actions (capabilities + session dispatch).
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { resolveFloatingToolbarActions } from '@/core/selection/resolveFloatingToolbarActions'
import { registerBuiltins } from '@/core/registry/registerBuiltins'
import { historyEngine } from '@/core/history/HistoryEngine'
import { normalizeDocument } from '@/core/document/normalizeDocument'
import { createEmptyDocument, defaultPermissions } from '@/core/document/createDocument'
import { applyCommand } from '@/core/editor/commands'
import { canFlipElement } from '@/core/permissions/canFlipElement'
import { templateRulesEngine } from '@/core/rules/TemplateRulesEngine'
import { useEditorStore } from '@/store/editorStore'
import { editorSession } from '@/sdk/session/EditorSession'
import { DEFAULT_INTERACTION_STATE } from '@/types/interaction'
import {
  authorDoc,
  baseTransform,
  groupEl,
  legacyThreeElements,
  nestedOuterSiblingDoc,
  textEl,
} from './floatingToolbarP0cFixtures'

function caps(doc: ReturnType<typeof authorDoc>, ids: string[], path: string[] = []) {
  return resolveFloatingToolbarActions(doc, ids, path)
}

function load(doc: ReturnType<typeof authorDoc>) {
  historyEngine.clear()
  useEditorStore.setState({
    document: normalizeDocument(doc),
    selectedIds: [],
    selectedId: null,
    lastError: null,
    interaction: { ...DEFAULT_INTERACTION_STATE },
  })
}

describe('P0-C.2 — resolveFloatingToolbarActions', () => {
  beforeEach(() => {
    registerBuiltins()
  })

  describe('Selection matrix', () => {
    it('none → all disabled', () => {
      const c = caps(legacyThreeElements(), [])
      expect(c.duplicate).toBe(false)
      expect(c.delete).toBe(false)
      expect(c.group).toBe(false)
      expect(c.ungroup).toBe(false)
      expect(c.reasons.duplicate).toBe('empty')
    })

    it('single → duplicate + delete; no group/ungroup', () => {
      const c = caps(legacyThreeElements(), ['a'])
      expect(c.duplicate).toBe(true)
      expect(c.delete).toBe(true)
      expect(c.group).toBe(false)
      expect(c.ungroup).toBe(false)
      expect(c.reasons.group).toBe('minCount')
      expect(c.reasons.ungroup).toBe('notGroup')
    })

    it('multi → duplicate + delete + group; no ungroup', () => {
      const c = caps(legacyThreeElements(), ['a', 'b'])
      expect(c.duplicate).toBe(true)
      expect(c.delete).toBe(true)
      expect(c.group).toBe(true)
      expect(c.ungroup).toBe(false)
      expect(c.reasons.ungroup).toBe('multi')
    })

    it('group → duplicate + delete + ungroup; no group', () => {
      const doc = authorDoc([
        groupEl('g', ['a', 'b'], baseTransform(0, 0, 100, 80)),
        textEl('a', baseTransform(0, 0, 40, 20)),
        textEl('b', baseTransform(50, 0, 40, 20)),
      ])
      const c = caps(doc, ['g'])
      expect(c.duplicate).toBe(true)
      expect(c.delete).toBe(true)
      expect(c.group).toBe(false)
      expect(c.ungroup).toBe(true)
    })

    it('nested context: siblings inside activeGroupPath can group', () => {
      const doc = nestedOuterSiblingDoc()
      const c = caps(doc, ['inner', 'sib'], ['outer'])
      expect(c.group).toBe(true)
      expect(c.duplicate).toBe(true)
      expect(c.delete).toBe(true)
      expect(c.ungroup).toBe(false)
    })

    it('nested: single child group can ungroup', () => {
      const doc = nestedOuterSiblingDoc()
      const c = caps(doc, ['inner'], ['outer'])
      expect(c.ungroup).toBe(true)
      expect(c.group).toBe(false)
    })

    it('mixed out-of-context → fail-closed (no partial)', () => {
      const doc = nestedOuterSiblingDoc()
      const c = caps(doc, ['sib', 'leaf'], ['outer'])
      expect(c.group).toBe(false)
      expect(c.duplicate).toBe(false)
      expect(c.delete).toBe(false)
      expect(c.reasons.group).toBe('context')
    })

    it('locked → all mutating actions disabled', () => {
      const doc = authorDoc([
        textEl('a', baseTransform(0, 0, 40, 20), { locked: true }),
        textEl('b', baseTransform(50, 0, 40, 20)),
      ])
      const c = caps(doc, ['a', 'b'])
      expect(c.duplicate).toBe(false)
      expect(c.delete).toBe(false)
      expect(c.group).toBe(false)
      expect(c.flip).toBe(false)
      expect(c.reasons.group).toBe('locked')
    })

    it('constraints.group === false → group disabled (fail-closed)', () => {
      const doc = authorDoc([
        textEl('a', baseTransform(0, 0, 40, 20), {
          constraints: { selectable: true, move: true, group: false },
        }),
        textEl('b', baseTransform(50, 0, 40, 20)),
      ])
      const c = caps(doc, ['a', 'b'])
      expect(c.group).toBe(false)
      expect(c.reasons.group).toBe('capability')
      expect(c.duplicate).toBe(true)
      expect(c.delete).toBe(true)
    })

    it('missing id → fail-closed', () => {
      const c = caps(legacyThreeElements(), ['a', 'missing'])
      expect(c.group).toBe(false)
      expect(c.duplicate).toBe(false)
      expect(c.reasons.duplicate).toBe('missing')
    })

    it('active group itself not selectable in path → context deny', () => {
      const doc = nestedOuterSiblingDoc()
      const c = caps(doc, ['outer'], ['outer'])
      expect(c.ungroup).toBe(false)
      expect(c.reasons.ungroup).toBe('context')
    })
  })

  describe('Group fail-closed (no partial)', () => {
    it('does not enable group when only a subset is in context', () => {
      const doc = nestedOuterSiblingDoc()
      const c = caps(doc, ['sib', 'leaf'], ['outer'])
      expect(c.group).toBe(false)
      expect(c.reasons.group).toBe('context')
    })
  })
})

describe('P0-C.2 — session actions + History', () => {
  beforeEach(() => {
    registerBuiltins()
    historyEngine.clear()
  })

  it('duplicateSelected goes through History', () => {
    load(legacyThreeElements())
    useEditorStore.getState().selectElements(['a'])
    expect(historyEngine.canUndo()).toBe(false)
    editorSession.duplicateSelected()
    expect(historyEngine.canUndo()).toBe(true)
    const ids = useEditorStore.getState().document!.elements.map((el) => el.id)
    expect(ids.length).toBeGreaterThan(3)
  })

  it('deleteSelected goes through History', () => {
    load(legacyThreeElements())
    useEditorStore.getState().selectElements(['a'])
    editorSession.deleteSelected()
    expect(historyEngine.canUndo()).toBe(true)
    expect(useEditorStore.getState().document!.elements.find((el) => el.id === 'a')).toBeUndefined()
  })

  it('groupSelected goes through History and selects new group', () => {
    load(legacyThreeElements())
    useEditorStore.getState().selectElements(['a', 'b'])
    editorSession.groupSelected()
    expect(historyEngine.canUndo()).toBe(true)
    const group = useEditorStore.getState().document!.elements.find((el) => el.type === 'group')
    expect(group).toBeTruthy()
    expect(useEditorStore.getState().selectedIds).toEqual([group!.id])
  })

  it('ungroupSelected goes through History', () => {
    load(
      authorDoc([
        groupEl('g', ['a', 'b'], baseTransform(0, 0, 100, 80)),
        textEl('a', baseTransform(0, 0, 40, 20)),
        textEl('b', baseTransform(50, 0, 40, 20)),
      ]),
    )
    useEditorStore.getState().selectElements(['g'])
    editorSession.ungroupSelected()
    expect(historyEngine.canUndo()).toBe(true)
    expect(useEditorStore.getState().document!.elements.some((el) => el.id === 'g')).toBe(false)
  })

  it('groupSelected respects activeGroupPath parent', () => {
    load(nestedOuterSiblingDoc())
    useEditorStore.setState({
      interaction: {
        ...useEditorStore.getState().interaction,
        activeGroupPath: ['outer'],
      },
    })
    useEditorStore.getState().selectElements(['inner', 'sib'])
    editorSession.groupSelected()
    const doc = useEditorStore.getState().document!
    const newGroup = doc.elements.find(
      (el) => el.type === 'group' && el.id !== 'outer' && el.id !== 'inner',
    )
    expect(newGroup).toBeTruthy()
    expect(newGroup!.parentId).toBe('outer')
  })
})

describe('P0-C.2-FIX — Flip aligned with FlipElement (not resize)', () => {
  beforeEach(() => {
    registerBuiltins()
    historyEngine.clear()
  })

  function sessionDocNoResize() {
    return normalizeDocument(
      createEmptyDocument({
        type: 'session',
        canvas: { width: 400, height: 400, unit: 'px', dpi: 72, backgroundColor: '#fff' },
        permissions: defaultPermissions({
          lockMaster: false,
          canEdit: true,
          canAddElements: true,
          canDeleteElements: true,
        }),
        elements: [
          textEl('a', baseTransform(10, 10, 40, 20), {
            constraints: {
              selectable: true,
              move: true,
              resize: false,
              rotate: true,
              changeText: true,
            },
          }),
        ],
      }),
    )
  }

  it('constraints.resize === false → Flip still enabled (not tied to resize)', () => {
    const doc = sessionDocNoResize()
    const c = resolveFloatingToolbarActions(doc, ['a'], [])
    expect(c.flip).toBe(true)
    expect(templateRulesEngine.can(doc.elements[0]!, 'resize', doc).allowed).toBe(false)
    expect(canFlipElement(doc, doc.elements[0]!).allowed).toBe(true)
  })

  it('Flip enabled ⇒ flipSelected executes (History + scale sign change)', () => {
    const doc = sessionDocNoResize()
    load(doc)
    useEditorStore.getState().selectElements(['a'])
    const before = useEditorStore.getState().document!.elements.find((el) => el.id === 'a')!
    expect(before.transform.scaleX).toBe(1)

    const actions = resolveFloatingToolbarActions(
      useEditorStore.getState().document!,
      useEditorStore.getState().selectedIds,
      useEditorStore.getState().interaction.activeGroupPath,
    )
    expect(actions.flip).toBe(true)

    expect(historyEngine.canUndo()).toBe(false)
    editorSession.flipSelected('horizontal')
    expect(historyEngine.canUndo()).toBe(true)

    const after = useEditorStore.getState().document!.elements.find((el) => el.id === 'a')!
    expect(after.transform.scaleX).toBe(-1)
    expect(useEditorStore.getState().lastError).toBeNull()
  })

  it('FlipElement command succeeds when resize constraint is false', () => {
    const doc = sessionDocNoResize()
    const result = applyCommand(doc, {
      type: 'FlipElement',
      elementId: 'a',
      axis: 'vertical',
      timestamp: Date.now(),
    })
    expect(result.success).toBe(true)
    const el = result.document.elements.find((item) => item.id === 'a')!
    expect(el.transform.scaleY).toBe(-1)
  })

  it('locked customer → Flip OFF and FlipElement fails (aligned)', () => {
    const doc = normalizeDocument(
      createEmptyDocument({
        type: 'session',
        canvas: { width: 400, height: 400, unit: 'px', dpi: 72, backgroundColor: '#fff' },
        permissions: defaultPermissions({ lockMaster: false, canEdit: true }),
        elements: [
          textEl('a', baseTransform(0, 0, 40, 20), {
            locked: true,
            constraints: { selectable: true, move: true, resize: true },
          }),
        ],
      }),
    )
    const c = resolveFloatingToolbarActions(doc, ['a'], [])
    expect(c.flip).toBe(false)
    const result = applyCommand(doc, {
      type: 'FlipElement',
      elementId: 'a',
      axis: 'horizontal',
      timestamp: Date.now(),
    })
    expect(result.success).toBe(false)
  })
})
