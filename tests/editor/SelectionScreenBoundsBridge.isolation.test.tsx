/**
 * P0-C.1 FIX — Selection screen-bounds bridge isolation (Creator ≠ Author channel).
 */
// @vitest-environment jsdom
import { act, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'
import { screenRectFromXYWH } from '@/editor/canvas/floatingToolbarPlacement'
import {
  createSelectionScreenBoundsBridge,
  type SelectionScreenBoundsBridge,
  type SelectionScreenBoundsPayload,
} from '@/editor/canvas/selectionScreenBoundsBridge'
import {
  SelectionScreenBoundsProvider,
  useOptionalSelectionScreenBoundsBridge,
} from '@/editor/canvas/SelectionScreenBoundsContext'

function payload(left: number): NonNullable<SelectionScreenBoundsPayload> {
  return {
    selection: screenRectFromXYWH(left, 10, 20, 20),
    hostWidth: 800,
    hostHeight: 600,
  }
}

function leftOf(p: SelectionScreenBoundsPayload): number | undefined {
  return p?.selection.left
}

describe('P0-C.1 FIX — bridge isolation', () => {
  describe('Independent bridges', () => {
    it('bridge A publish(A) / bridge B publish(B) → subscribers stay isolated', () => {
      const a = createSelectionScreenBoundsBridge()
      const b = createSelectionScreenBoundsBridge()
      const seenA: SelectionScreenBoundsPayload[] = []
      const seenB: SelectionScreenBoundsPayload[] = []
      a.subscribe((p) => seenA.push(p))
      b.subscribe((p) => seenB.push(p))

      const boundsA = payload(100)
      const boundsB = payload(200)
      a.publish(boundsA)
      b.publish(boundsB)

      expect(seenA.at(-1)).toEqual(boundsA)
      expect(seenB.at(-1)).toEqual(boundsB)
      expect(a.getSnapshot()).toEqual(boundsA)
      expect(b.getSnapshot()).toEqual(boundsB)
    })
  })

  describe('Cross-talk', () => {
    it('A publish(A2) does not change subscriber B snapshot', () => {
      const a = createSelectionScreenBoundsBridge()
      const b = createSelectionScreenBoundsBridge()
      const boxB: { snap: SelectionScreenBoundsPayload } = { snap: null }
      b.subscribe((p) => {
        boxB.snap = p
      })

      const boundsA = payload(1)
      const boundsB = payload(2)
      const boundsA2 = payload(3)

      a.publish(boundsA)
      b.publish(boundsB)
      a.publish(boundsA2)

      expect(boxB.snap).toEqual(boundsB)
      expect(b.getSnapshot()).toEqual(boundsB)
      expect(a.getSnapshot()).toEqual(boundsA2)
    })
  })

  describe('Unsubscribe', () => {
    it('unsubscribe removes only that listener on that bridge', () => {
      const bridge = createSelectionScreenBoundsBridge()
      const seen1: SelectionScreenBoundsPayload[] = []
      const seen2: SelectionScreenBoundsPayload[] = []
      const unsub1 = bridge.subscribe((p) => seen1.push(p))
      bridge.subscribe((p) => seen2.push(p))

      const first = payload(10)
      bridge.publish(first)
      unsub1()
      const second = payload(20)
      bridge.publish(second)

      expect(seen1.filter((p) => p !== null)).toEqual([first])
      expect(seen2.filter((p) => p !== null)).toEqual([first, second])
    })

    it('unsubscribe on bridge A does not affect bridge B listeners', () => {
      const a = createSelectionScreenBoundsBridge()
      const b = createSelectionScreenBoundsBridge()
      const seenA: SelectionScreenBoundsPayload[] = []
      const seenB: SelectionScreenBoundsPayload[] = []
      const unsubA = a.subscribe((p) => seenA.push(p))
      b.subscribe((p) => seenB.push(p))

      unsubA()
      a.publish(payload(1))
      b.publish(payload(2))

      expect(seenA.filter((p) => p !== null)).toEqual([])
      expect(leftOf(seenB.at(-1) ?? null)).toBe(2)
    })
  })

  describe('Provider isolation', () => {
    function BridgeCapture({
      onReady,
    }: {
      onReady: (bridge: SelectionScreenBoundsBridge) => void
    }) {
      const bridge = useOptionalSelectionScreenBoundsBridge()
      useEffect(() => {
        if (bridge) onReady(bridge)
      }, [bridge, onReady])
      return null
    }

    function ToolbarProbe({
      onSnap,
      testId,
    }: {
      onSnap: (p: SelectionScreenBoundsPayload) => void
      testId: string
    }) {
      const bridge = useOptionalSelectionScreenBoundsBridge()
      const [snap, setSnap] = useState<SelectionScreenBoundsPayload>(null)
      useEffect(() => {
        if (!bridge) return
        return bridge.subscribe((p) => {
          setSnap(p)
          onSnap(p)
        })
      }, [bridge, onSnap])
      return <div data-testid={testId} data-left={snap?.selection.left ?? ''} />
    }

    it('Provider A / Provider B — each toolbar receives only its channel', () => {
      const host = document.createElement('div')
      document.body.appendChild(host)
      const root = createRoot(host)

      const box: {
        bridgeA: SelectionScreenBoundsBridge | null
        bridgeB: SelectionScreenBoundsBridge | null
        snapA: SelectionScreenBoundsPayload
        snapB: SelectionScreenBoundsPayload
      } = {
        bridgeA: null,
        bridgeB: null,
        snapA: null,
        snapB: null,
      }

      act(() => {
        root.render(
          <div>
            <SelectionScreenBoundsProvider>
              <BridgeCapture onReady={(b) => { box.bridgeA = b }} />
              <ToolbarProbe testId="toolbar-a" onSnap={(p) => { box.snapA = p }} />
            </SelectionScreenBoundsProvider>
            <SelectionScreenBoundsProvider>
              <BridgeCapture onReady={(b) => { box.bridgeB = b }} />
              <ToolbarProbe testId="toolbar-b" onSnap={(p) => { box.snapB = p }} />
            </SelectionScreenBoundsProvider>
          </div>,
        )
      })

      expect(box.bridgeA).toBeTruthy()
      expect(box.bridgeB).toBeTruthy()
      expect(box.bridgeA).not.toBe(box.bridgeB)

      act(() => {
        box.bridgeA!.publish(payload(111))
        box.bridgeB!.publish(payload(222))
      })

      expect(leftOf(box.snapA)).toBe(111)
      expect(leftOf(box.snapB)).toBe(222)
      expect(
        (host.querySelector('[data-testid="toolbar-a"]') as HTMLElement).getAttribute('data-left'),
      ).toBe('111')
      expect(
        (host.querySelector('[data-testid="toolbar-b"]') as HTMLElement).getAttribute('data-left'),
      ).toBe('222')

      act(() => {
        box.bridgeA!.publish(payload(333))
      })

      expect(leftOf(box.snapA)).toBe(333)
      expect(leftOf(box.snapB)).toBe(222)
      expect(leftOf(box.bridgeB!.getSnapshot())).toBe(222)

      act(() => {
        root.unmount()
      })
      host.remove()
    })

    it('dual-editor: Creator publish does not alter Author toolbar channel', () => {
      const host = document.createElement('div')
      document.body.appendChild(host)
      const root = createRoot(host)

      const box: {
        creator: SelectionScreenBoundsBridge | null
        author: SelectionScreenBoundsBridge | null
      } = { creator: null, author: null }

      act(() => {
        root.render(
          <div>
            <SelectionScreenBoundsProvider>
              <BridgeCapture onReady={(b) => { box.creator = b }} />
              <ToolbarProbe testId="toolbar-creator" onSnap={() => {}} />
            </SelectionScreenBoundsProvider>
            <SelectionScreenBoundsProvider>
              <BridgeCapture onReady={(b) => { box.author = b }} />
              <ToolbarProbe testId="toolbar-author" onSnap={() => {}} />
            </SelectionScreenBoundsProvider>
          </div>,
        )
      })

      act(() => {
        box.creator!.publish(payload(10))
        box.author!.publish(payload(90))
      })

      expect(
        (host.querySelector('[data-testid="toolbar-creator"]') as HTMLElement).getAttribute(
          'data-left',
        ),
      ).toBe('10')
      expect(
        (host.querySelector('[data-testid="toolbar-author"]') as HTMLElement).getAttribute(
          'data-left',
        ),
      ).toBe('90')

      act(() => {
        box.creator!.publish(payload(55))
      })

      expect(
        (host.querySelector('[data-testid="toolbar-creator"]') as HTMLElement).getAttribute(
          'data-left',
        ),
      ).toBe('55')
      expect(
        (host.querySelector('[data-testid="toolbar-author"]') as HTMLElement).getAttribute(
          'data-left',
        ),
      ).toBe('90')
      expect(leftOf(box.author!.getSnapshot())).toBe(90)

      act(() => {
        root.unmount()
      })
      host.remove()
    })
  })
})
