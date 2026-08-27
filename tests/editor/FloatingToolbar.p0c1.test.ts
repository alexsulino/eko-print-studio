/**
 * P0-C.1 — Floating toolbar placement + visual screen bounds (pure).
 */
// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import {
  FLOATING_TOOLBAR_GAP,
  resolveFloatingToolbarPosition,
  screenRectFromXYWH,
  unionScreenRects,
} from '@/editor/canvas/floatingToolbarPlacement'
import { createSelectionScreenBoundsBridge } from '@/editor/canvas/selectionScreenBoundsBridge'
import {
  getSelectionStageClientRect,
  stageRectToHostRect,
} from '@/components/CanvasEditor/selectionVisualScreenBounds'

describe('P0-C.1 — floating toolbar placement', () => {
  describe('Selection / visibility', () => {
    it('no selection → bridge null (toolbar hidden)', () => {
      const bridge = createSelectionScreenBoundsBridge()
      bridge.publish(null)
      expect(bridge.getSnapshot()).toBeNull()
    })

    it('single selection → bounds payload published', () => {
      const bridge = createSelectionScreenBoundsBridge()
      const selection = screenRectFromXYWH(100, 200, 80, 40)
      bridge.publish({
        selection,
        hostWidth: 800,
        hostHeight: 600,
      })
      expect(bridge.getSnapshot()?.selection).toEqual(selection)
    })

    it('multi-selection → union of bounds', () => {
      const union = unionScreenRects([
        screenRectFromXYWH(10, 10, 40, 20),
        screenRectFromXYWH(100, 80, 30, 30),
        screenRectFromXYWH(50, 40, 20, 10),
      ])
      expect(union).toEqual({
        left: 10,
        top: 10,
        right: 130,
        bottom: 110,
        width: 120,
        height: 100,
      })
    })

    it('empty union → null', () => {
      expect(unionScreenRects([])).toBeNull()
    })
  })

  describe('Rotation — visual client rects, not BASE x/y/w/h', () => {
    it('uses getClientRect AABB (differs from naive BASE box)', () => {
      const nodeMap = new Map([
        [
          'rot',
          {
            getStage: () => ({}) as never,
            getClientRect: () => ({ x: 40, y: 30, width: 70, height: 70 }),
          },
        ],
      ])
      const visual = getSelectionStageClientRect(['rot'], nodeMap)
      expect(visual).toEqual(screenRectFromXYWH(40, 30, 70, 70))
      // Naive BASE for a 40×20 box at (50,50) would not match rotated AABB.
      expect(visual).not.toEqual(screenRectFromXYWH(50, 50, 40, 20))
    })
  })

  describe('Zoom / pan mapping', () => {
    it('stage rect maps into host-local coords (zoom/pan via stage container offset)', () => {
      const stageEl = document.createElement('div')
      const hostEl = document.createElement('div')
      Object.defineProperty(stageEl, 'getBoundingClientRect', {
        value: () => ({ left: 200, top: 100, width: 400, height: 300, right: 600, bottom: 400 }),
      })
      Object.defineProperty(hostEl, 'getBoundingClientRect', {
        value: () => ({ left: 150, top: 80, width: 500, height: 400, right: 650, bottom: 480 }),
      })
      // Stage-local selection at (20, 30) after zoom/pan already baked into client rect.
      const hostLocal = stageRectToHostRect(screenRectFromXYWH(20, 30, 50, 40), stageEl, hostEl)
      expect(hostLocal.left).toBe(200 + 20 - 150)
      expect(hostLocal.top).toBe(100 + 30 - 80)
      expect(hostLocal.width).toBe(50)
      expect(hostLocal.height).toBe(40)
    })

    it('50% / 100% / 200% — placement tracks screen-space selection center (when unclamped)', () => {
      const toolbar = { width: 200, height: 40 }
      const host = { width: 2000, height: 2000 }
      for (const scale of [0.5, 1, 2]) {
        const selection = screenRectFromXYWH(400 * scale, 400 * scale, 80 * scale, 40 * scale)
        const pos = resolveFloatingToolbarPosition(selection, host, toolbar)
        expect(pos.left + toolbar.width / 2).toBeCloseTo(
          selection.left + selection.width / 2,
          5,
        )
        expect(pos.placement).toBe('above')
        expect(pos.top).toBe(selection.top - FLOATING_TOOLBAR_GAP - toolbar.height)
      }
    })

    it('pan shift moves toolbar with selection', () => {
      const toolbar = { width: 180, height: 36 }
      const host = { width: 800, height: 600 }
      const a = resolveFloatingToolbarPosition(screenRectFromXYWH(100, 200, 60, 40), host, toolbar)
      const b = resolveFloatingToolbarPosition(screenRectFromXYWH(160, 260, 60, 40), host, toolbar)
      expect(b.left - a.left).toBe(60)
      expect(b.top - a.top).toBe(60)
    })
  })

  describe('Placement / clamp', () => {
    const toolbar = { width: 200, height: 40 }
    const host = { width: 400, height: 300 }

    it('space above → toolbar above', () => {
      const pos = resolveFloatingToolbarPosition(
        screenRectFromXYWH(100, 100, 80, 40),
        host,
        toolbar,
      )
      expect(pos.placement).toBe('above')
      expect(pos.top).toBe(100 - FLOATING_TOOLBAR_GAP - 40)
    })

    it('no space above → fallback below', () => {
      const pos = resolveFloatingToolbarPosition(
        screenRectFromXYWH(100, 10, 80, 40),
        host,
        toolbar,
      )
      expect(pos.placement).toBe('below')
      expect(pos.top).toBe(10 + 40 + FLOATING_TOOLBAR_GAP)
    })

    it('near left edge → clamp left', () => {
      const pos = resolveFloatingToolbarPosition(
        screenRectFromXYWH(5, 100, 20, 20),
        host,
        toolbar,
      )
      expect(pos.left).toBe(0)
    })

    it('near right edge → clamp left', () => {
      const pos = resolveFloatingToolbarPosition(
        screenRectFromXYWH(380, 100, 20, 20),
        host,
        toolbar,
      )
      expect(pos.left).toBe(host.width - toolbar.width)
    })

    it('near top → below fallback', () => {
      const pos = resolveFloatingToolbarPosition(
        screenRectFromXYWH(150, 4, 40, 20),
        host,
        toolbar,
      )
      expect(pos.placement).toBe('below')
    })

    it('near bottom → vertical clamp keeps toolbar in host', () => {
      const pos = resolveFloatingToolbarPosition(
        screenRectFromXYWH(150, 280, 40, 20),
        host,
        toolbar,
      )
      expect(pos.top).toBeLessThanOrEqual(host.height - toolbar.height)
      expect(pos.top).toBeGreaterThanOrEqual(0)
    })
  })

  describe('Bridge (instance)', () => {
    it('subscribers receive updates without Zustand', () => {
      const bridge = createSelectionScreenBoundsBridge()
      const seen: Array<unknown> = []
      const unsub = bridge.subscribe((p) => seen.push(p))
      bridge.publish({
        selection: screenRectFromXYWH(1, 2, 3, 4),
        hostWidth: 10,
        hostHeight: 20,
      })
      bridge.publish(null)
      unsub()
      expect(seen[0]).toBeNull() // initial
      expect(seen[1]).toMatchObject({ hostWidth: 10 })
      expect(seen[2]).toBeNull()
    })
  })
})
