/**
 * Minimal fixtures for P0-C.1–C.3 — no Equalize / Author unlock kits.
 */
import type { EkoElement } from '@/types/element'
import {
  editableDoc,
  authorMasterDoc,
  baseTransform,
  groupEl,
  textEl,
} from '../layout/compositionP0bFixtures'

export {
  baseTransform,
  textEl,
  groupEl,
  wireParents,
  editableDoc,
  authorMasterDoc,
  legacyThreeElements,
  multiStackDoc,
  stackVerticalStartDoc,
  load,
} from '../layout/compositionP0bFixtures'

/** Unlocked Template Master for UI tests that require Author bypass semantics. */
export function authorDoc(elements: EkoElement[]) {
  return authorMasterDoc(elements)
}

/** Nested outer group with inner group + sibling — P0-A context tests. */
export function nestedOuterSiblingDoc() {
  return editableDoc([
    groupEl('outer', ['inner', 'sib'], baseTransform(0, 0, 300, 220)),
    groupEl('inner', ['leaf'], baseTransform(0, 0, 160, 80)),
    textEl('leaf', baseTransform(0, 0, 80, 20), { zIndex: 1 }),
    textEl('sib', baseTransform(0, 120, 50, 30), { zIndex: 0 }),
  ])
}
