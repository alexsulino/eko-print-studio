import type { EkoDocument } from '@/types/document'
import { GroupEngine } from './GroupEngine'

/** Leaf of the transient editing path (UI-only — never persisted on EkoDocument). */
export function getActiveGroupId(path: readonly string[]): string | null {
  return path.length ? path[path.length - 1]! : null
}

export function getDirectChildIds(document: EkoDocument, groupId: string): string[] {
  const group = document.elements.find((el) => el.id === groupId)
  if (!group || group.type !== 'group') return []
  return [...group.properties.childIds]
}

/**
 * When editing inside a group, only direct children of the active group are selectable.
 * Outside any group context, all elements remain selectable (existing behavior).
 */
export function isSelectableInGroupContext(
  document: EkoDocument,
  elementId: string,
  path: readonly string[],
): boolean {
  const activeId = getActiveGroupId(path)
  if (!activeId) return true
  if (elementId === activeId) return false
  return getDirectChildIds(document, activeId).includes(elementId)
}

/** Dim / mute hit targets outside the active editing scope. */
export function isOutsideGroupContext(
  document: EkoDocument,
  elementId: string,
  path: readonly string[],
): boolean {
  const activeId = getActiveGroupId(path)
  if (!activeId) return false
  if (elementId === activeId) return false
  return !getDirectChildIds(document, activeId).includes(elementId)
}

export interface GroupBreadcrumbItem {
  id: string
  name: string
}

export function buildGroupBreadcrumb(
  document: EkoDocument,
  path: readonly string[],
): GroupBreadcrumbItem[] {
  return path.map((id) => {
    const el = document.elements.find((item) => item.id === id)
    return {
      id,
      name: el?.name ?? el?.slug ?? id,
    }
  })
}

/** Validate that `groupId` can be entered from the current path. */
export function canEnterGroup(
  document: EkoDocument,
  groupId: string,
  path: readonly string[],
): boolean {
  const el = document.elements.find((item) => item.id === groupId)
  if (!el || el.type !== 'group') return false
  const activeId = getActiveGroupId(path)
  if (!activeId) {
    // Root enter: allow entering any group when selected.
    return true
  }
  return getDirectChildIds(document, activeId).includes(groupId)
}

export function isDescendantOfGroup(
  document: EkoDocument,
  elementId: string,
  groupId: string,
): boolean {
  return GroupEngine.getDescendantIds(document, groupId).includes(elementId)
}
