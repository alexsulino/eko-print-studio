export { resolveCanvasSelection } from './canvasSelection'
export type { CanvasClickModifiers } from './canvasSelection'

export {
  describeMoveCommand,
  describeTransformCommand,
  describeTransformCommands,
} from './canvasTransform'
export type { CanvasMovePayload, CanvasTransformPayload } from './canvasTransform'

export {
  CANVAS_FOUNDATION_SNAP,
  SNAP_ROADMAP_DEFAULTS,
} from './snapConfig'
export type { SnapRoadmapFlags } from './snapConfig'

export { TextEditOverlay } from './TextEditOverlay'
export type { TextEditOverlayProps } from './TextEditOverlay'

export {
  FLOATING_TOOLBAR_GAP,
  FLOATING_TOOLBAR_FALLBACK_SIZE,
  screenRectFromXYWH,
  unionScreenRects,
  resolveFloatingToolbarPosition,
} from './floatingToolbarPlacement'
export type {
  ScreenRect,
  FloatingToolbarPlacement,
  FloatingToolbarPosition,
  HostSize,
  ToolbarSize,
} from './floatingToolbarPlacement'

export {
  createSelectionScreenBoundsBridge,
} from './selectionScreenBoundsBridge'
export type {
  SelectionScreenBoundsBridge,
  SelectionScreenBoundsPayload,
} from './selectionScreenBoundsBridge'

export {
  SelectionScreenBoundsProvider,
  useSelectionScreenBoundsBridge,
  useOptionalSelectionScreenBoundsBridge,
} from './SelectionScreenBoundsContext'
