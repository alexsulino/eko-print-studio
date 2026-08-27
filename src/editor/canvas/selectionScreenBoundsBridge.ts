/**
 * Ephemeral selection screen-bounds bridge (presentation).
 * Instantiable per editor tree — not a module singleton, not Zustand/History.
 */
import type { ScreenRect } from './floatingToolbarPlacement'

export type SelectionScreenBoundsPayload = {
  /** Selection AABB in canvas-host local coordinates. */
  selection: ScreenRect
  hostWidth: number
  hostHeight: number
} | null

type Listener = (payload: SelectionScreenBoundsPayload) => void

export type SelectionScreenBoundsBridge = {
  publish: (payload: SelectionScreenBoundsPayload) => void
  subscribe: (listener: Listener) => () => void
  getSnapshot: () => SelectionScreenBoundsPayload
}

/** Create an isolated channel for one editor tree (Creator or Author). */
export function createSelectionScreenBoundsBridge(): SelectionScreenBoundsBridge {
  let current: SelectionScreenBoundsPayload = null
  const listeners = new Set<Listener>()

  return {
    publish(payload) {
      current = payload
      for (const listener of listeners) listener(payload)
    },
    subscribe(listener) {
      listeners.add(listener)
      listener(current)
      return () => {
        listeners.delete(listener)
      }
    },
    getSnapshot() {
      return current
    },
  }
}
