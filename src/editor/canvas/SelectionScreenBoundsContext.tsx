/**
 * Per-editor-tree channel for floating-toolbar screen bounds.
 */
import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react'
import {
  createSelectionScreenBoundsBridge,
  type SelectionScreenBoundsBridge,
} from './selectionScreenBoundsBridge'

const SelectionScreenBoundsContext = createContext<SelectionScreenBoundsBridge | null>(null)

export function SelectionScreenBoundsProvider({ children }: { children: ReactNode }) {
  const bridgeRef = useRef<SelectionScreenBoundsBridge | null>(null)
  if (!bridgeRef.current) {
    bridgeRef.current = createSelectionScreenBoundsBridge()
  }

  useEffect(() => {
    const bridge = bridgeRef.current
    return () => {
      bridge?.publish(null)
    }
  }, [])

  return (
    <SelectionScreenBoundsContext.Provider value={bridgeRef.current}>
      {children}
    </SelectionScreenBoundsContext.Provider>
  )
}

/** Required when under SelectionScreenBoundsProvider. */
export function useSelectionScreenBoundsBridge(): SelectionScreenBoundsBridge {
  const bridge = useContext(SelectionScreenBoundsContext)
  if (!bridge) {
    throw new Error('useSelectionScreenBoundsBridge must be used within SelectionScreenBoundsProvider')
  }
  return bridge
}

/** Optional — CanvasEditor / FloatingToolbar may render outside a provider in tests. */
export function useOptionalSelectionScreenBoundsBridge(): SelectionScreenBoundsBridge | null {
  return useContext(SelectionScreenBoundsContext)
}
