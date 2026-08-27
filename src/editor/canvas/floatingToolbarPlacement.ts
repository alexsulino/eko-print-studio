/**
 * Floating toolbar screen geometry — presentation-only, no document/History coupling.
 */

export type ScreenRect = {
  left: number
  top: number
  right: number
  bottom: number
  width: number
  height: number
}

export type FloatingToolbarPlacement = 'above' | 'below'

export type FloatingToolbarPosition = {
  left: number
  top: number
  placement: FloatingToolbarPlacement
}

/** Gap between selection AABB and toolbar edge (CSS px, not document px). */
export const FLOATING_TOOLBAR_GAP = 8

/** Fallback size before the toolbar DOM is measured. */
export const FLOATING_TOOLBAR_FALLBACK_SIZE = { width: 220, height: 40 } as const

export function screenRectFromXYWH(x: number, y: number, width: number, height: number): ScreenRect {
  return {
    left: x,
    top: y,
    right: x + width,
    bottom: y + height,
    width,
    height,
  }
}

/** Axis-aligned union of visual screen rects (multi-selection). */
export function unionScreenRects(rects: readonly ScreenRect[]): ScreenRect | null {
  if (!rects.length) return null
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (const r of rects) {
    left = Math.min(left, r.left)
    top = Math.min(top, r.top)
    right = Math.max(right, r.right)
    bottom = Math.max(bottom, r.bottom)
  }
  if (!Number.isFinite(left) || !Number.isFinite(top)) return null
  return {
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top,
  }
}

export type HostSize = {
  width: number
  height: number
}

export type ToolbarSize = {
  width: number
  height: number
}

/**
 * Prefer above selection (horizontally centered); fallback below; clamp inside host.
 * Coordinates are host-local (host origin = 0,0).
 */
export function resolveFloatingToolbarPosition(
  selection: ScreenRect,
  host: HostSize,
  toolbar: ToolbarSize,
  gap: number = FLOATING_TOOLBAR_GAP,
): FloatingToolbarPosition {
  const tw = Math.max(0, toolbar.width)
  const th = Math.max(0, toolbar.height)
  const hostW = Math.max(0, host.width)
  const hostH = Math.max(0, host.height)

  const aboveTop = selection.top - gap - th
  const belowTop = selection.bottom + gap
  const placement: FloatingToolbarPlacement = aboveTop >= 0 ? 'above' : 'below'
  let top = placement === 'above' ? aboveTop : belowTop

  let left = selection.left + selection.width / 2 - tw / 2

  const maxLeft = Math.max(0, hostW - tw)
  const maxTop = Math.max(0, hostH - th)
  left = clamp(left, 0, maxLeft)
  top = clamp(top, 0, maxTop)

  return { left, top, placement }
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}
