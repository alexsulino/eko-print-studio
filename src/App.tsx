import { useEffect, useRef, useState } from 'react'
import { CanvasEditor } from '@/components/CanvasEditor/CanvasEditor'
import { AssetLibrary } from '@/editor/assets'
import { LayersPanel } from '@/editor/layers'
import { PropertiesPanel } from '@/editor/inspector'
import { ElementsQuickAdd } from '@/editor/elements'
import { PageNavigator } from '@/editor/pages'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { DiagnosticsPanel } from '@/components/Diagnostics/DiagnosticsPanel'
import {
  BottomStatusBar,
  EditorLayout,
  LeftSidebar,
  RightInspector,
  TopToolbar,
} from '@/editor/layout'
import { useDiagnosticsMode } from '@/hooks/useDiagnosticsMode'
import { useKeyboardEngine } from '@/hooks/useKeyboardEngine'
import {
  EditorProvider,
  useEditor,
  useEditorSession,
  useEditorSnapshot,
  useThemeMode,
} from '@/sdk/react/EditorProvider'
import {
  ConfirmHost,
  ContextMenuHost,
  FloatingToolbar,
  ToastHost,
  themeEngine,
} from '@/ui'
import type { CommerceProvider } from '@/core/platform/providers'
import { bootCommerceFromUrl } from '@/providers/commerce'
import { getCommerceBootStage } from '@/providers/commerce/commerceBootStage'
import { localDocumentProvider } from '@/providers/LocalDocumentProvider'
import { LocalPersistenceProvider } from '@/providers/LocalPersistenceProvider'
import { createSessionExport } from '@/providers/export'
import { EkoPrintStudio } from '@/sdk/EkoPrintStudio'
import '@/styles/editor.css'
import '@/ui/styles/ui.css'

function createEditor() {
  // Standalone: Local persistence + Domain export.
  // Commerce boot swaps persistence + export + CommerceProvider via providers/commerce.
  return new EkoPrintStudio({
    documentProvider: localDocumentProvider,
    providers: {
      persistence: new LocalPersistenceProvider(),
      export: createSessionExport({ includeRaster: false }),
    },
  })
}

function CreatorApp() {
  const editor = useEditor()
  const session = useEditorSession()
  const snap = useEditorSnapshot()
  const bootstrappedRef = useRef(false)
  const commerceProviderRef = useRef<CommerceProvider | null>(null)
  const [commerceMode, setCommerceMode] = useState(false)
  const [commerceBootError, setCommerceBootError] = useState<string | null>(null)
  const { open: diagnosticsOpen, setOpen: setDiagnosticsOpen } = useDiagnosticsMode()
  const { mode, setMode } = useThemeMode('canva')

  useKeyboardEngine(Boolean(snap.document))

  useEffect(() => {
    themeEngine.setTheme(mode)
  }, [mode])

  useEffect(() => {
    if (bootstrappedRef.current) return
    bootstrappedRef.current = true
    const params = new URLSearchParams(window.location.search)
    const isCommerce = Boolean(
      params.get('templateId') || params.get('sessionId') || params.get('customizationId'),
    )
    if (!isCommerce) {
      void editor.bootstrap()
      return
    }
    // INV-9: commerce intent → success or explicit error; never silent standalone.
    void bootCommerceFromUrl({ editor })
      .then((result) => {
        if (!result) {
          setCommerceBootError(
            'Commerce boot failed: missing templateId/sessionId/customizationId resolution.',
          )
          return
        }
        commerceProviderRef.current = result.provider
        setCommerceMode(true)
        setCommerceBootError(null)
        const theme = params.get('theme') as 'canva' | 'light' | 'dark' | null
        if (theme) setMode(theme)
      })
      .catch((error: unknown) => {
        const stage = getCommerceBootStage(error) ?? 'unknown'
        const message = error instanceof Error ? error.message : String(error)
        console.error('[EkoPrintStudio] Commerce boot failed (INV-9: no standalone fallback)', {
          stage,
          error,
        })
        setCommerceBootError(`Commerce boot failed (${stage}): ${message}`)
      })
  }, [editor, setMode])

  const document = snap.document
  const activePage =
    document?.pages?.find((p) => p.id === snap.activePageId) ?? document?.pages?.[0] ?? null

  const pageInfo = document
    ? `${activePage?.name ?? 'Page'} · ${document.pages?.length ?? 1} page(s) · ${document.elements.length} elements`
    : 'Page —'

  const saveHandler = document
    ? async () => {
        const commerce = commerceProviderRef.current ?? editor.getCommerce()
        if (commerceMode && commerce) {
          await commerce.finalize()
          commerce.notifyHostClose()
          return
        }
        session.saveLocalDownload()
      }
    : undefined

  const canvasMessage = commerceBootError
    ? commerceBootError
    : snap.lastError
      ? snap.lastError
      : commerceMode
        ? 'Abrindo personalização…'
        : 'Abrindo template…'

  return (
    <div className="editor-app">
      <EditorLayout
        toolbar={
          <TopToolbar
            documentTitle={snap.documentTitle}
            zoomPercent={snap.zoomPercent}
            canUndo={snap.canUndo}
            canRedo={snap.canRedo}
            gridVisible={snap.grid.visible}
            guidesVisible={snap.guidesVisible}
            themeMode={mode}
            onUndo={document ? () => session.undo() : undefined}
            onRedo={document ? () => session.redo() : undefined}
            onZoomIn={document ? () => session.zoomIn() : undefined}
            onZoomOut={document ? () => session.zoomOut() : undefined}
            onZoom100={document ? () => session.zoomTo100() : undefined}
            onFit={document ? () => session.fitViewport() : undefined}
            onFitWorkspace={document ? () => session.fitWorkspace() : undefined}
            onToggleGrid={document ? () => session.toggleGridVisible() : undefined}
            onToggleGuides={document ? () => session.toggleGuidesVisible() : undefined}
            onPreview={document ? () => void editor.generateProductionPreview().catch(() => session.preview()) : undefined}
            onOpen={
              document
                ? () =>
                    session.openFilePicker((json) => {
                      session.importJson(json)
                    })
                : undefined
            }
            onSave={saveHandler ? () => void saveHandler() : undefined}
            onThemeCycle={() => {
              const order = ['canva', 'light', 'dark'] as const
              const idx = order.indexOf(mode)
              setMode(order[(idx + 1) % order.length]!)
            }}
          />
        }
        left={
          <LeftSidebar
            layersContent={<LayersPanel />}
            assetsContent={<AssetLibrary />}
            textContent={<ElementsQuickAdd kind="text" />}
            shapesContent={<ElementsQuickAdd kind="shapes" />}
            imagesContent={<AssetLibrary />}
          />
        }
        canvas={
          snap.isLoading || !document || commerceBootError ? (
            <div className="canvas-empty">{canvasMessage}</div>
          ) : (
            <ErrorBoundary region="canvas">
              <CanvasEditor />
            </ErrorBoundary>
          )
        }
        canvasOverlay={<FloatingToolbar />}
        right={<RightInspector propertiesContent={<PropertiesPanel />} />}
        bottom={
          <>
            <PageNavigator />
            <BottomStatusBar pageInfo={pageInfo} zoomLabel={`Zoom ${snap.zoomPercent}%`} />
          </>
        }
      />
      <ToastHost />
      <ConfirmHost />
      <ContextMenuHost />
      {import.meta.env.DEV && diagnosticsOpen ? (
        <DiagnosticsPanel onClose={() => setDiagnosticsOpen(false)} />
      ) : null}
    </div>
  )
}

export default function App() {
  const editorRef = useRef<EkoPrintStudio | null>(null)
  if (!editorRef.current) {
    editorRef.current = createEditor()
  }
  return (
    <EditorProvider editor={editorRef.current}>
      <CreatorApp />
    </EditorProvider>
  )
}
