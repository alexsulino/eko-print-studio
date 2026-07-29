import type { CommerceEmbedMode, CommerceProductContext } from '@/types/commerce'
import type { CommerceProvider } from '@/core/platform/providers'
import type { EkoPrintStudio } from '@/sdk/EkoPrintStudio'
import { createCommerceProvider } from './createCommerceProvider'
import { withCommerceBootStage } from './commerceBootStage'

export interface CommerceHostBootOptions {
  editor: EkoPrintStudio
  /** Defaults from URL search params when omitted. */
  search?: string
  targetOrigin?: string
  /**
   * Override platform detection. Default: URL `platform` / `commerce`,
   * else `woocommerce` for backward-compatible embeds.
   */
  platform?: string
}

export interface CommerceHostBootResult {
  provider: CommerceProvider
  record: Awaited<ReturnType<CommerceProvider['start']>>
}

/**
 * Platform-agnostic editor boot for storefront embeds.
 * Reads public query params, resolves CommerceProvider, prepare + start.
 * App.tsx must call this — never import a concrete Woo/Shopify class.
 */
export async function bootCommerceFromUrl(
  options: CommerceHostBootOptions,
): Promise<CommerceHostBootResult | null> {
  const params = new URLSearchParams(
    options.search ?? (typeof window !== 'undefined' ? window.location.search : ''),
  )
  const templateId = params.get('templateId') || ''
  const productId = params.get('productId') || ''
  // Official reopen key is customizationId; sessionId is the persistence resume key (v1: equal).
  const customizationId =
    params.get('customizationId') || params.get('sessionId') || undefined
  const sessionId = params.get('sessionId') || customizationId || undefined
  const embed = (params.get('embed') as CommerceEmbedMode | null) || 'modal'
  const autosaveMs = Number(params.get('autosaveMs') ?? 15000)
  const variationId = params.get('variationId') || undefined
  const hostOrigin = params.get('hostOrigin') || undefined
  const restUrl = params.get('restUrl') || undefined
  const persistenceToken = params.get('persistenceToken') || undefined
  const previewZoomRaw = Number(params.get('previewZoomMaxPx') ?? params.get('maxPreviewEdge') ?? 1536)
  const maxPreviewEdge = [1024, 1536, 2048, 3072].includes(previewZoomRaw)
    ? previewZoomRaw
    : 1536
  const platform =
    options.platform ||
    params.get('platform') ||
    params.get('commerce') ||
    'woocommerce'

  if (!templateId && !sessionId) {
    return null
  }

  const provider = await withCommerceBootStage('createCommerceProvider', () =>
    createCommerceProvider({
      platform,
      editor: options.editor,
      defaultEmbedMode: embed,
      targetOrigin: options.targetOrigin ?? hostOrigin ?? '*',
    }),
  )

  await withCommerceBootStage('prepare', () =>
    provider.prepare?.({
      sessionId,
      customizationId,
      embedMode: embed,
      autosaveMs: Number.isFinite(autosaveMs) ? autosaveMs : 15000,
      maxPreviewEdge,
      restUrl: restUrl || undefined,
      persistenceToken: persistenceToken || undefined,
      hostOrigin: hostOrigin || undefined,
      hostMeta: { restUrl },
    }),
  )

  await withCommerceBootStage('configureCommerce', () => {
    options.editor.configureCommerce(provider)
  })

  const product: CommerceProductContext = {
    productId: productId || 'unknown',
    templateId: templateId || 'unknown',
    variationId,
    quantity: 1,
    hostMeta: { hostOrigin, restUrl, platform },
  }

  const record = await withCommerceBootStage('start', () =>
    provider.start({
      product,
      sessionId,
      customizationId,
      embedMode: embed,
      autosaveMs: Number.isFinite(autosaveMs) ? autosaveMs : 15000,
      hostWindow: typeof window !== 'undefined' ? window.parent : undefined,
      targetOrigin: options.targetOrigin ?? hostOrigin ?? '*',
    }),
  )

  return { provider, record }
}
