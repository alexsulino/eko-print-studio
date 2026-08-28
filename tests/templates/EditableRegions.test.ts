import { beforeEach, describe, expect, it } from 'vitest'
import { cloneToSession } from '@/core/document/cloneToSession'
import { normalizeDocument } from '@/core/document/normalizeDocument'
import { templateRegistry } from '@/core/templates'
import { templateRulesEngine } from '@/core/rules/TemplateRulesEngine'
import { isProtectedElement } from '@/editor/layers/protectedElement'
import { editorSession } from '@/sdk/session/EditorSession'
import { useEditorStore } from '@/store/editorStore'
import { sampleMasterTemplate } from '@/data/sampleDocuments'
import type { EkoDocument } from '@/types/document'

function authorMaster(): EkoDocument {
  return normalizeDocument({
    ...sampleMasterTemplate,
    permissions: {
      ...sampleMasterTemplate.permissions,
      lockMaster: false,
      canEdit: true,
    },
  })
}

function creatorSession(): EkoDocument {
  return normalizeDocument(cloneToSession(sampleMasterTemplate))
}

function lockedMaster(): EkoDocument {
  return normalizeDocument({
    ...sampleMasterTemplate,
    permissions: {
      ...sampleMasterTemplate.permissions,
      lockMaster: true,
    },
  })
}

describe('Editable Regions — store integration', () => {
  beforeEach(() => {
    templateRegistry.clear()
    useEditorStore.setState({ document: null, lastError: null })
  })

  it('setElementCustomerEditable toggles editable and syncs constraints on template master', () => {
    const master = authorMaster()
    const title = master.elements.find((el) => el.slug === 'demo-title')!
    useEditorStore.setState({ document: master })

    const ok = useEditorStore.getState().setElementCustomerEditable(title.id, false)
    expect(ok).toBe(true)

    const updated = useEditorStore.getState().document?.elements.find((el) => el.id === title.id)!
    expect(updated.editable).toBe(false)
    expect(updated.constraints.move).toBe(false)
    expect(updated.constraints.selectable).toBe(false)
  })

  it('setElementInteractionConstraints patches only the specified constraint', () => {
    const master = authorMaster()
    const title = master.elements.find((el) => el.slug === 'demo-title')!
    const beforeMove = title.constraints.move
    const beforeResize = title.constraints.resize
    useEditorStore.setState({ document: master })

    const ok = useEditorStore.getState().setElementInteractionConstraints(title.id, { move: false })
    expect(ok).toBe(true)

    const updated = useEditorStore.getState().document?.elements.find((el) => el.id === title.id)!
    expect(updated.constraints.move).toBe(false)
    expect(updated.constraints.resize).toBe(beforeResize)
    expect(updated.editable).toBe(title.editable)
    expect(beforeMove).not.toBe(false)
  })

  it('rejects permission changes on session documents without mutation', () => {
    const session = creatorSession()
    const title = session.elements.find((el) => el.slug === 'demo-title')!
    const snapshot = structuredClone(session)
    useEditorStore.setState({ document: session })

    const editableOk = useEditorStore.getState().setElementCustomerEditable(title.id, false)
    const constraintsOk = useEditorStore
      .getState()
      .setElementInteractionConstraints(title.id, { move: false })

    expect(editableOk).toBe(false)
    expect(constraintsOk).toBe(false)
    expect(useEditorStore.getState().document).toEqual(snapshot)
  })

  it('rejects permission changes on archived template masters', () => {
    const master = authorMaster()
    const title = master.elements.find((el) => el.slug === 'demo-title')!
    templateRegistry.register({
      id: master.id,
      name: master.metadata.name,
      status: 'archived',
      document: master,
    })
    useEditorStore.setState({ document: master })

    const ok = useEditorStore.getState().setElementCustomerEditable(title.id, false)
    expect(ok).toBe(false)
    expect(
      useEditorStore.getState().document?.elements.find((el) => el.id === title.id)?.editable,
    ).toBe(true)
  })
})

describe('Editable Regions — EditorSession delegation', () => {
  beforeEach(() => {
    templateRegistry.clear()
    useEditorStore.setState({ document: null, lastError: null })
  })

  it('delegates customer editable and interaction constraints to the store', () => {
    const master = authorMaster()
    const title = master.elements.find((el) => el.slug === 'demo-title')!
    useEditorStore.setState({ document: master })

    expect(editorSession.setElementCustomerEditable(title.id, false)).toBe(true)
    expect(
      useEditorStore.getState().document?.elements.find((el) => el.id === title.id)?.editable,
    ).toBe(false)

    expect(editorSession.setElementInteractionConstraints(title.id, { resize: false })).toBe(true)
    expect(
      useEditorStore.getState().document?.elements.find((el) => el.id === title.id)?.constraints
        .resize,
    ).toBe(false)
  })
})

describe('Editable Regions — protectedElement', () => {
  it('marks customer-locked and hierarchy-locked elements as protected in Creator', () => {
    const session = creatorSession()
    const title = session.elements.find((el) => el.slug === 'demo-title')!
    const brand = session.elements.find((el) => el.slug === 'brand-logo')!

    expect(isProtectedElement({ ...title, editable: false }, session)).toBe(true)
    expect(isProtectedElement({ ...title, editable: true, locked: true }, session)).toBe(true)
    expect(isProtectedElement({ ...title, editable: true, locked: false }, session)).toBe(false)
    expect(isProtectedElement(brand, session)).toBe(true)
  })

  it('bypasses customer protection in Author Master context', () => {
    const master = authorMaster()
    const brand = master.elements.find((el) => el.slug === 'brand-logo')!
    expect(brand.editable).toBe(false)
    expect(isProtectedElement(brand, master)).toBe(false)
  })

  it('Creator brand with editable=true is not visually protected; Rules Engine governs interaction', () => {
    const session = creatorSession()
    const brand = session.elements.find((el) => el.slug === 'brand-logo')!
    const editableBrand = {
      ...brand,
      editable: true,
      locked: false,
      metadata: { role: 'brand-mark' },
      constraints: { ...brand.constraints, selectable: true, move: true },
    }

    expect(editableBrand.category).toBe('brand')
    expect(isProtectedElement(editableBrand, session)).toBe(false)
    expect(templateRulesEngine.can(editableBrand, 'select', session).allowed).toBe(true)
    expect(templateRulesEngine.can(editableBrand, 'move', session).allowed).toBe(true)
  })

  it('locked master: isProtectedElement alone does not imply editing is allowed', () => {
    const locked = lockedMaster()
    const title = locked.elements.find((el) => el.slug === 'demo-title')!

    expect(locked.permissions.lockMaster).toBe(true)
    expect(isProtectedElement(title, locked)).toBe(false)
    expect(templateRulesEngine.can(title, 'select', locked).allowed).toBe(false)
    expect(templateRulesEngine.can(title, 'move', locked).allowed).toBe(false)
  })

  it('keeps system/guide elements visually protected in Creator', () => {
    const session = creatorSession()
    const guide = session.elements.find((el) => el.slug === 'safe-area-hint')!

    expect(guide.category).toBe('system')
    expect(guide.metadata?.guide).toBe(true)
    expect(isProtectedElement(guide, session)).toBe(true)
  })
})
