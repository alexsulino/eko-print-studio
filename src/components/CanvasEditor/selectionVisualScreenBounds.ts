/**
 * Collect visual selection AABB from Konva nodes (rotation-aware via getClientRect).
 * Canvas-layer only — FloatingToolbar consumes the published ScreenRect, not Konva.
 */
import {
  screenRectFromXYWH,
  unionScreenRects,
  type ScreenRect,
} from '@/editor/canvas/floatingToolbarPlacement'
import type { SelectionScreenBoundsBridge } from '@/editor/canvas/selectionScreenBoundsBridge'

/** Minimal node surface used by tests (Konva.Node-compatible). */
export type VisualBoundsNode = {
  getClientRect: (config?: object) => { x: number; y: number; width: number; height: number }
  getStage: () => { container: () => HTMLElement } | null
}

export type VisualBoundsNodeMap = {
  get: (id: string) => VisualBoundsNode | null | undefined
}

/**
 * Union of stage-space client rects for selected nodes.
 * Uses Konva getClientRect (relative to stage) — includes zoom/pan layer + rotation.
 */
export function getSelectionStageClientRect(
  selectedIds: readonly string[],
  nodeMap: VisualBoundsNodeMap,
): ScreenRect | null {
  if (!selectedIds.length) return null
  const rects: ScreenRect[] = []
  for (const id of selectedIds) {
    const node = nodeMap.get(id)
    if (!node) continue
    const stage = node.getStage()
    if (!stage) continue
    const box = node.getClientRect({ relativeTo: stage as never })
    if (!Number.isFinite(box.width) || !Number.isFinite(box.height)) continue
    if (box.width <= 0 && box.height <= 0) continue
    rects.push(screenRectFromXYWH(box.x, box.y, box.width, box.height))
  }
  return unionScreenRects(rects)
}

/**
 * Convert a stage-local ScreenRect into canvas-host local coordinates.
 */
export function stageRectToHostRect(
  stageRect: ScreenRect,
  stageContainer: HTMLElement,
  hostElement: HTMLElement,
): ScreenRect {
  const stageBb = stageContainer.getBoundingClientRect()
  const hostBb = hostElement.getBoundingClientRect()
  const left = stageBb.left + stageRect.left - hostBb.left
  const top = stageBb.top + stageRect.top - hostBb.top
  return screenRectFromXYWH(left, top, stageRect.width, stageRect.height)
}

/**
 * Full pipeline: selected Konva nodes → host-local selection AABB → publish on the given bridge.
 */
export function publishSelectionVisualBounds(args: {
  selectedIds: readonly string[]
  nodeMap: VisualBoundsNodeMap
  hostElement: HTMLElement | null
  bridge: SelectionScreenBoundsBridge
}): void {
  const { selectedIds, nodeMap, hostElement, bridge } = args
  if (!hostElement || selectedIds.length === 0) {
    bridge.publish(null)
    return
  }

  const stageRect = getSelectionStageClientRect(selectedIds, nodeMap)
  if (!stageRect) {
    bridge.publish(null)
    return
  }

  let stageContainer: HTMLElement | null = null
  for (const id of selectedIds) {
    const node = nodeMap.get(id)
    const stage = node?.getStage()
    if (stage) {
      stageContainer = stage.container()
      break
    }
  }
  if (!stageContainer) {
    bridge.publish(null)
    return
  }

  const hostBb = hostElement.getBoundingClientRect()
  const selection = stageRectToHostRect(stageRect, stageContainer, hostElement)
  bridge.publish({
    selection,
    hostWidth: hostBb.width,
    hostHeight: hostBb.height,
  })
}
