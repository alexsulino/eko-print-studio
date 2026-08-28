import { describe, expect, it } from 'vitest'
import { applyCommand } from '@/core/editor/commands'
import { cloneToSession } from '@/core/document/cloneToSession'
import { normalizeDocument } from '@/core/document/normalizeDocument'
import { exportDocument, importDocument } from '@/core/document/serializeDocument'
import { createEmptyDocument } from '@/core/document/createDocument'
import {
  applyCustomerEditable,
  applyInteractionConstraints,
  AUTHOR_INTERACTION_CONSTRAINTS,
  isAuthorMasterEditing,
  readInteractionConstraint,
} from '@/core/permissions'
import { templateRulesEngine } from '@/core/rules/TemplateRulesEngine'
import { sampleMasterTemplate } from '@/data/sampleDocuments'
import type { EkoDocument } from '@/types/document'
import type { EkoElement } from '@/types/element'
import type { InteractionConstraintKey } from '@/core/permissions/interactionConstraints'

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

function creatorSession() {
  return normalizeDocument(cloneToSession(sampleMasterTemplate))
}

function withConstraint(el: EkoElement, key: InteractionConstraintKey, allowed: boolean): EkoElement {
  return applyInteractionConstraints(el, { [key]: allowed })
}

describe('Interaction Rules — contract', () => {
  it('maps AUTHOR_INTERACTION_CONSTRAINTS to TemplateRulesEngine rule actions', () => {
    expect(AUTHOR_INTERACTION_CONSTRAINTS.length).toBe(10)
    for (const spec of AUTHOR_INTERACTION_CONSTRAINTS) {
      expect(spec.key).toBeTruthy()
      expect(spec.ruleAction).toBeTruthy()
    }
  })

  it('treats undefined constraint as allowed in Creator when editable', () => {
    const session = creatorSession()
    const title = session.elements.find((el) => el.slug === 'demo-title')!
    const sparse = { ...title, constraints: {} as EkoElement['constraints'] }
    expect(readInteractionConstraint(sparse, 'move')).toBe(true)
    expect(templateRulesEngine.can(sparse, 'move', session).allowed).toBe(true)
  })
})

describe('Interaction Rules — per constraint (Creator)', () => {
  const session = creatorSession()
  const base = session.elements.find((el) => el.slug === 'demo-title')!

  for (const { key, ruleAction } of AUTHOR_INTERACTION_CONSTRAINTS) {
    it(`denies ${ruleAction} when ${key} is false`, () => {
      const el = withConstraint(base, key, false)
      expect(templateRulesEngine.can(el, ruleAction, session).allowed).toBe(false)
    })
  }

  it('allows move when move=true but resize=false', () => {
    const el = applyInteractionConstraints(base, { move: true, resize: false })
    expect(templateRulesEngine.can(el, 'move', session).allowed).toBe(true)
    expect(templateRulesEngine.can(el, 'resize', session).allowed).toBe(false)
  })
})

describe('Interaction Rules — editable + constraints', () => {
  it('editable=false blocks all actions regardless of constraints', () => {
    const session = creatorSession()
    const el = applyInteractionConstraints(
      { ...session.elements.find((e) => e.slug === 'demo-title')!, editable: false },
      { move: true, resize: true, selectable: true },
    )
    expect(templateRulesEngine.can(el, 'move', session).allowed).toBe(false)
    expect(templateRulesEngine.can(el, 'select', session).allowed).toBe(false)
  })

  it('editable=true respects individual constraint denials', () => {
    const session = creatorSession()
    const el = applyInteractionConstraints(
      session.elements.find((e) => e.slug === 'demo-title')!,
      { rotate: false },
    )
    expect(templateRulesEngine.can(el, 'rotate', session).allowed).toBe(false)
    expect(templateRulesEngine.can(el, 'move', session).allowed).toBe(true)
  })
})

describe('Interaction Rules — Author bypass', () => {
  it('Author can move when customer move is denied', () => {
    const master = authorMaster()
    const title = master.elements.find((el) => el.slug === 'demo-title')!
    const el = withConstraint(title, 'move', false)
    expect(templateRulesEngine.can(el, 'move', master).allowed).toBe(true)
  })

  it('denies editing system guides even in Author Master', () => {
    const master = authorMaster()
    const guide = master.elements[0]!
    const el = { ...guide, metadata: { ...guide.metadata, guide: true } }
    expect(templateRulesEngine.can(el, 'move', master).allowed).toBe(false)
    expect(templateRulesEngine.can(el, 'select', master).allowed).toBe(false)
  })
})

describe('Interaction Rules — isAuthorMasterEditing (Contract A)', () => {
  it('A1: unlocked template with productId is Author Master', () => {
    const master = authorMaster()
    expect(master.metadata.productId).toBeTruthy()
    expect(isAuthorMasterEditing(master)).toBe(true)
  })

  it('A2: unlocked template without productId is still Author Master', () => {
    const master = normalizeDocument(
      createEmptyDocument({
        type: 'template',
        permissions: {
          ...sampleMasterTemplate.permissions,
          lockMaster: false,
          canEdit: true,
        },
        elements: [],
      }),
    )
    expect(master.metadata.productId).toBeUndefined()
    expect(isAuthorMasterEditing(master)).toBe(true)
  })

  it('A3: locked template is not Author Master', () => {
    expect(isAuthorMasterEditing(sampleMasterTemplate)).toBe(false)
  })

  it('A4: session is never Author Master', () => {
    expect(isAuthorMasterEditing(creatorSession())).toBe(false)
  })
})

describe('Interaction Rules — locked/editable select (Contract B)', () => {
  const session = creatorSession()
  const base = session.elements.find((el) => el.slug === 'demo-title')!

  it('locked + editable:false + select => DENY', () => {
    const el = { ...base, locked: true, editable: false }
    expect(templateRulesEngine.can(el, 'select', session).allowed).toBe(false)
  })

  it('locked + editable:true + select => DENY', () => {
    const el = { ...base, locked: true, editable: true }
    expect(templateRulesEngine.can(el, 'select', session).allowed).toBe(false)
  })

  it('unlocked + editable:false + select => DENY', () => {
    const el = { ...base, locked: false, editable: false }
    expect(templateRulesEngine.can(el, 'select', session).allowed).toBe(false)
  })

  it('unlocked + editable:true + select => ALLOW', () => {
    const el = { ...base, locked: false, editable: true }
    expect(templateRulesEngine.can(el, 'select', session).allowed).toBe(true)
  })
})

describe('Interaction Rules — commands & persistence', () => {
  it('SetElementInteractionConstraints updates master element', () => {
    const master = authorMaster()
    const title = master.elements.find((el) => el.slug === 'demo-title')!
    const result = applyCommand(master, {
      type: 'SetElementInteractionConstraints',
      elementId: title.id,
      constraints: { move: false, changeText: false },
      timestamp: Date.now(),
    })
    expect(result.success).toBe(true)
    const next = result.document!.elements.find((el) => el.id === title.id)!
    expect(next.constraints.move).toBe(false)
    expect(next.constraints.changeText).toBe(false)
  })

  it('SetElementCustomerEditable updates master element', () => {
    const master = authorMaster()
    const title = master.elements.find((el) => el.slug === 'demo-title')!
    const result = applyCommand(master, {
      type: 'SetElementCustomerEditable',
      elementId: title.id,
      editable: false,
      timestamp: Date.now(),
    })
    expect(result.success).toBe(true)
    const next = result.document!.elements.find((el) => el.id === title.id)!
    expect(next.editable).toBe(false)
    expect(next.constraints.move).toBe(false)
  })

  it('rejects constraint patch on session documents', () => {
    const session = creatorSession()
    const title = session.elements.find((el) => el.slug === 'demo-title')!
    const result = applyCommand(session, {
      type: 'SetElementInteractionConstraints',
      elementId: title.id,
      constraints: { move: false },
      timestamp: Date.now(),
    })
    expect(result.success).toBe(false)
  })

  it('rejects customer editable patch on session documents', () => {
    const session = creatorSession()
    const title = session.elements.find((el) => el.slug === 'demo-title')!
    const result = applyCommand(session, {
      type: 'SetElementCustomerEditable',
      elementId: title.id,
      editable: false,
      timestamp: Date.now(),
    })
    expect(result.success).toBe(false)
  })

  it('survives serialize round-trip', () => {
    const master = authorMaster()
    const title = master.elements.find((el) => el.slug === 'demo-title')!
    const edited = applyCommand(master, {
      type: 'SetElementInteractionConstraints',
      elementId: title.id,
      constraints: { crop: false },
      timestamp: Date.now(),
    }).document!
    const roundTrip = importDocument(exportDocument(edited))
    expect(roundTrip.elements.find((el) => el.id === title.id)?.constraints.crop).toBe(false)
  })

  it('cloneToSession preserves constraints', () => {
    const master = authorMaster()
    const title = master.elements.find((el) => el.slug === 'demo-title')!
    const edited = applyCommand(master, {
      type: 'SetElementInteractionConstraints',
      elementId: title.id,
      constraints: { replaceImage: false },
      timestamp: Date.now(),
    }).document!
    const session = cloneToSession(edited)
    const sessionEl = session.elements.find((el) => el.id === title.id)!
    expect(sessionEl.constraints.replaceImage).toBe(false)
    expect(templateRulesEngine.can(sessionEl, 'replaceImage', session).allowed).toBe(false)
  })

  it('applyCustomerEditable helper matches command semantics', () => {
    const session = creatorSession()
    const title = session.elements.find((el) => el.slug === 'demo-title')!
    const patched = applyCustomerEditable(title, false)
    expect(patched.editable).toBe(false)
    expect(patched.constraints.delete).toBe(false)
    expect(templateRulesEngine.can(patched, 'move', session).allowed).toBe(false)
  })
})

describe('Interaction Rules — legacy', () => {
  it('legacy element without constraints keeps safe Creator defaults', () => {
    const legacy = createEmptyDocument({
      type: 'template',
      elements: [
        {
          id: 'el_legacy',
          type: 'text',
          category: 'customer',
          visible: true,
          locked: false,
          editable: true,
          zIndex: 0,
          transform: { x: 0, y: 0, width: 100, height: 40, rotation: 0, scaleX: 1, scaleY: 1 },
          metadata: {},
          constraints: {},
          properties: {
            text: 'Hi',
            fontFamily: 'Roboto',
            fontSize: 16,
            fill: '#111',
          },
        },
      ],
    })
    const session = normalizeDocument(cloneToSession(legacy))
    const el = session.elements[0]!
    expect(templateRulesEngine.can(el, 'move', session).allowed).toBe(true)
  })
})
