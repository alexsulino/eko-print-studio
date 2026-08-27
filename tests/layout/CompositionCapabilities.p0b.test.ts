/**
 * P0-B — Composition affordance capabilities (read-only gates).
 */
import { describe, expect, it } from 'vitest'
import {
  resolveCompositionCapabilities,
  compositionCapabilityTooltip,
} from '@/core/layout'
import {
  editableDoc,
  baseTransform,
  groupEl,
  legacyThreeElements,
  mixedStackLegacyDoc,
  multiStackDoc,
  stackHorizontalCenterPartialDoc,
  stackVerticalStartDoc,
  textEl,
} from './compositionP0bFixtures'

function caps(doc: ReturnType<typeof legacyThreeElements>, ids: string[], path: string[] = []) {
  return resolveCompositionCapabilities(doc, ids, path)
}

describe('P0-B — resolveCompositionCapabilities', () => {
  describe('Align', () => {
    it('legacy enabled', () => {
      const c = caps(legacyThreeElements(), ['a', 'b', 'c'])
      expect(c.align.left).toBe(true)
      expect(c.align.center).toBe(true)
      expect(c.align.right).toBe(true)
      expect(c.align.top).toBe(true)
      expect(c.align.middle).toBe(true)
      expect(c.align.bottom).toBe(true)
    })

    it('partial disabled', () => {
      const c = caps(stackVerticalStartDoc(), ['a', 'b'])
      expect(c.align.left).toBe(false)
      expect(c.alignReasonKinds.left).toBe('partial')
      expect(c.reasons.align).toBe(compositionCapabilityTooltip('partial', ''))
    })

    it('mismatch disabled (cross-axis center on start stack)', () => {
      const c = caps(stackVerticalStartDoc(), ['a', 'b', 'c'])
      expect(c.align.left).toBe(true)
      expect(c.align.center).toBe(false)
      expect(c.alignReasonKinds.center).toBe('mismatch')
      expect(c.align.right).toBe(false)
      expect(c.alignReasonKinds.right).toBe('mismatch')
    })

    it('multi disabled', () => {
      const c = caps(multiStackDoc(), ['a', 'b'])
      expect(c.align.left).toBe(false)
      expect(c.reasonKinds.align).toBe('multi')
    })

    it('mixed disabled', () => {
      const c = caps(mixedStackLegacyDoc(), ['a', 'x'])
      expect(c.align.left).toBe(false)
      expect(c.reasonKinds.align).toBe('mixed')
    })

    it('pack disabled on pack-axis modes', () => {
      const c = caps(stackVerticalStartDoc(), ['a', 'b', 'c'])
      expect(c.align.top).toBe(false)
      expect(c.alignReasonKinds.top).toBe('pack')
      expect(c.align.middle).toBe(false)
      expect(c.align.bottom).toBe(false)
      expect(c.align.left).toBe(true)
    })
  })

  describe('Center', () => {
    it('legacy enabled', () => {
      const c = caps(legacyThreeElements(), ['a', 'b'])
      expect(c.center.horizontal).toBe(true)
      expect(c.center.vertical).toBe(true)
    })

    it('stack cross (full siblings) enabled — not pack-gated', () => {
      const c = caps(stackVerticalStartDoc(), ['a', 'b', 'c'])
      expect(c.center.horizontal).toBe(true)
      expect(c.center.vertical).toBe(true)
    })

    it('partial disabled', () => {
      const c = caps(stackVerticalStartDoc(), ['a', 'b'])
      expect(c.center.horizontal).toBe(false)
      expect(c.reasonKinds.center).toBe('partial')
    })

    it('multi disabled', () => {
      const c = caps(multiStackDoc(), ['a', 'b'])
      expect(c.center.horizontal).toBe(false)
      expect(c.reasonKinds.center).toBe('multi')
    })

    it('mixed disabled', () => {
      const c = caps(mixedStackLegacyDoc(), ['a', 'x'])
      expect(c.center.horizontal).toBe(false)
      expect(c.reasonKinds.center).toBe('mixed')
    })
  })

  describe('Distribute / Spacing / Tidy', () => {
    it('legacy enabled', () => {
      const c = caps(legacyThreeElements(), ['a', 'b', 'c'])
      expect(c.distribute.horizontal).toBe(true)
      expect(c.distribute.vertical).toBe(true)
      expect(c.distribute.spacingHorizontal).toBe(true)
      expect(c.distribute.tidyHorizontal).toBe(true)
    })

    it('pack disabled on pack axis only', () => {
      const c = caps(stackVerticalStartDoc(), ['a', 'b', 'c'])
      expect(c.distribute.vertical).toBe(false)
      expect(c.distributeReasonKinds.vertical).toBe('pack')
      expect(c.distribute.tidyVertical).toBe(false)
      expect(c.distribute.horizontal).toBe(true)
      expect(c.distribute.tidyHorizontal).toBe(true)
    })

    it('partial disabled', () => {
      const doc = stackHorizontalCenterPartialDoc()
      const c = caps(doc, ['a', 'b'])
      expect(c.distribute.horizontal).toBe(false)
      expect(c.distribute.vertical).toBe(false)
      expect(c.reasonKinds.distribute).toBe('partial')
      expect(c.distribute.tidyHorizontal).toBe(false)
    })

    it('multi disabled', () => {
      const c = caps(multiStackDoc(), ['a', 'a2', 'b'])
      expect(c.distribute.horizontal).toBe(false)
      expect(c.reasonKinds.distribute).toBe('multi')
    })
  })

  it('locked / immovable operand → blocked (atomic)', () => {
    const doc = editableDoc([
      textEl('a', baseTransform(0, 0, 20, 20), { locked: true }),
      textEl('b', baseTransform(40, 0, 20, 20)),
    ])
    const c = caps(doc, ['a', 'b'])
    expect(c.align.left).toBe(false)
    expect(c.center.horizontal).toBe(false)
    expect(c.distribute.horizontal).toBe(false)
    expect(c.reasonKinds.align).toBe('locked')
    expect(c.reasons.align).toBe(compositionCapabilityTooltip('locked', ''))
  })

  it('constraints.move false → blocked atomic (does not enable on unlocked peers)', () => {
    const doc = editableDoc([
      textEl('a', baseTransform(0, 0, 20, 20), {
        constraints: { selectable: true, move: false, resize: true, changeText: true },
      }),
      textEl('b', baseTransform(40, 0, 20, 20)),
      textEl('c', baseTransform(80, 0, 20, 20)),
    ])
    const c = caps(doc, ['a', 'b', 'c'])
    expect(c.align.left).toBe(false)
    expect(c.distribute.horizontal).toBe(false)
    expect(c.reasonKinds.align).toBe('locked')
  })

  it('invalid / empty group context → empty capabilities', () => {
    const doc = stackVerticalStartDoc()
    const c = caps(doc, ['a', 'b'], ['missing-group'])
    expect(c.align.left).toBe(false)
    expect(c.center.horizontal).toBe(false)
    expect(c.distribute.horizontal).toBe(false)
  })

  it('unknown stack mode does not invent an active stack', () => {
    const doc = editableDoc([
      groupEl(
        'g',
        ['a', 'b', 'c'],
        baseTransform(0, 0, 120, 120),
        { mode: 'diagonal' as 'vertical', gap: 10, alignment: 'start' },
      ),
      textEl('a', baseTransform(10, 0, 40, 20)),
      textEl('b', baseTransform(20, 30, 20, 35)),
      textEl('c', baseTransform(5, 60, 30, 20)),
    ])
    const c = caps(doc, ['a', 'b', 'c'])
    // Invalid stack → inactive/legacy: pack-axis must not disable as if stacked.
    expect(c.align.top).toBe(true)
    expect(c.distribute.vertical).toBe(true)
  })

  it('does not mutate the document', () => {
    const doc = stackVerticalStartDoc()
    const before = structuredClone(doc)
    resolveCompositionCapabilities(doc, ['a', 'b', 'c'], [])
    expect(doc).toEqual(before)
  })
})
