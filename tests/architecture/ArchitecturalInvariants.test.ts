/**
 * Architectural Invariants — regression shield (constitution).
 * @see docs/architecture/invariants.md
 */
import { describe, expect, it } from 'vitest'
import { readFile, access } from 'node:fs/promises'
import path from 'node:path'
import {
  CUSTOMIZATION_TRANSITIONS,
  canTransitionCustomization,
  ensureCustomizationFields,
} from '@/types/customization'
import { applyLifecycle } from '@/sdk/commerce/CustomizationLifecycle'
import type { PersonalizationSessionRecord } from '@/types/commerce'

const root = process.cwd()
const pluginRoot = path.join(root, 'integrations/woocommerce/eko-print-studio')

async function read(rel: string): Promise<string> {
  return readFile(path.join(root, rel), 'utf8')
}

describe('Architectural Invariants (docs/architecture/invariants.md)', () => {
  it('INV-10: constitution, CONTRIBUTING, and PR checklist exist', async () => {
    const invariants = await read('docs/architecture/invariants.md')
    expect(invariants.includes('INV-1')).toBe(true)
    expect(invariants.includes('INV-9')).toBe(true)
    expect(invariants.includes('INV-10')).toBe(true)
    expect(invariants.includes('INV-11')).toBe(true)
    expect(invariants.includes('INV-12')).toBe(true)
    expect(invariants.includes('INV-13')).toBe(true)
    expect(invariants.includes('INV-14')).toBe(true)
    expect(invariants.includes('Architectural Regression Tests')).toBe(true)

    const contributing = await read('CONTRIBUTING.md')
    expect(contributing.includes('invariants.md')).toBe(true)

    const pr = await read('.github/PULL_REQUEST_TEMPLATE.md')
    expect(pr.includes('Architectural gate')).toBe(true)
    expect(pr.includes('invariants.md')).toBe(true)

    const archReadme = await read('docs/architecture/README.md')
    expect(archReadme.includes('invariants.md')).toBe(true)
    expect(archReadme.includes('Princípios Fundamentais') || archReadme.includes('priority')).toBe(true)
  })

  it('INV-1: JsonMetaPersistence is the only JSON meta writer', async () => {
    const helper = await readFile(path.join(pluginRoot, 'services/JsonMetaPersistence.php'), 'utf8')
    expect(helper.includes('wp_slash')).toBe(true)
    expect(helper.includes('RuntimeException')).toBe(true)

    const { readdir } = await import('node:fs/promises')
    async function collectPhp(dir: string): Promise<string[]> {
      const entries = await readdir(dir, { withFileTypes: true })
      const files: string[] = []
      for (const entry of entries) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) files.push(...(await collectPhp(full)))
        else if (entry.name.endsWith('.php')) files.push(full)
      }
      return files
    }
    const offenders: string[] = []
    for (const file of await collectPhp(pluginRoot)) {
      if (file.endsWith(`${path.sep}JsonMetaPersistence.php`)) continue
      const src = await readFile(file, 'utf8')
      if (/update_post_meta\s*\([^;]*wp_json_encode/.test(src)) offenders.push(file)
      if (/add_meta_data\s*\([^;]*wp_json_encode/.test(src)) offenders.push(file)
      if (/update_post_meta\s*\([^;]*_eko_session_record/.test(src)) offenders.push(file)
      if (/update_post_meta\s*\([^;]*_eko_session_document/.test(src)) offenders.push(file)
    }
    expect(offenders).toEqual([])
  })

  it('INV-2: boot and host prioritize customizationId over sessionId', async () => {
    const boot = await read('src/providers/commerce/bootCommerceFromUrl.ts')
    expect(boot.includes('params.get(\'customizationId\')')).toBe(true)
    // customizationId is resolved before sessionId fallback chain
    const custIdx = boot.indexOf('params.get(\'customizationId\')')
    const sessIdx = boot.indexOf('params.get(\'sessionId\')')
    expect(custIdx).toBeGreaterThanOrEqual(0)
    expect(sessIdx).toBeGreaterThan(custIdx)

    const host = await read('src/providers/commerce/HostCommerceProvider.ts')
    expect(host.includes('options.customizationId ?? options.sessionId')).toBe(true)

    const bridge = await readFile(path.join(pluginRoot, 'assets/js/host-bridge.js'), 'utf8')
    expect(bridge.includes('customizationId')).toBe(true)
    expect(bridge.includes('buildEditorUrl')).toBe(true)
  })

  it('INV-3: host bridge treats sessionStorage as cache, not source of truth', async () => {
    const bridge = await readFile(path.join(pluginRoot, 'assets/js/host-bridge.js'), 'utf8')
    expect(bridge.includes('sessionStorage')).toBe(true)
    expect(
      bridge.includes('never the source of truth') ||
        bridge.includes('optional UX cache') ||
        bridge.includes('Official Customization'),
    ).toBe(true)
    expect(bridge.includes('resolveCustomization')).toBe(true)
    expect(bridge.includes('/customizations/') || bridge.includes('product-context')).toBe(true)
  })

  it('INV-4: invalid lifecycle transitions throw', () => {
    expect(canTransitionCustomization('created', 'ordered')).toBe(false)
    expect(CUSTOMIZATION_TRANSITIONS.editing).toContain('saved')
    expect(CUSTOMIZATION_TRANSITIONS.saved).toContain('finalized')
    expect(CUSTOMIZATION_TRANSITIONS.finalized).toContain('cart_attached')
    expect(CUSTOMIZATION_TRANSITIONS.cart_attached).toContain('ordered')

    const base = ensureCustomizationFields({
      id: 'psess_inv4',
      status: 'finalized',
      product: { productId: '1', templateId: 't' },
      documentId: 'd',
      masterId: 't',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    } as PersonalizationSessionRecord)
    expect(() => applyLifecycle(base, 'created')).toThrow(/invalid transition/)
  })

  it('INV-5: openPersonalization resumes when sessionId is provided', async () => {
    const sdk = await read('src/sdk/EkoPrintStudio.ts')
    expect(sdk.includes('options.sessionId')).toBe(true)
    expect(sdk.includes('manager.resume')).toBe(true)
    expect(sdk.includes('manager.start')).toBe(true)
    // resume branch before start
    const resumeIdx = sdk.indexOf('manager.resume')
    const startIdx = sdk.indexOf('manager.start')
    expect(resumeIdx).toBeGreaterThanOrEqual(0)
    expect(startIdx).toBeGreaterThan(resumeIdx)
  })

  it('INV-6: upsert verification and Composite do not treat Local-only as commercial success', async () => {
    const repo = await readFile(path.join(pluginRoot, 'services/SessionRepository.php'), 'utf8')
    expect(repo.includes('persist verification failed')).toBe(true)
    expect(repo.includes('StorageManager')).toBe(true)

    const inline = await readFile(path.join(pluginRoot, 'storage/InlineDatabaseDriver.php'), 'utf8')
    expect(inline.includes('JsonMetaPersistence')).toBe(true)

    const composite = await read('src/providers/CompositePersistenceProvider.ts')
    expect(composite.includes('LOCAL_ONLY') || composite.includes('rethrows') || composite.includes('throw err')).toBe(
      true,
    )
    // Must rethrow after local mirror on primary failure
    expect(composite.includes('throw err') || composite.includes('throw error')).toBe(true)
  })

  it('ADR-0006 Phase 1–2: default remains InlineDatabaseDriver; FilesystemDriver is opt-in', async () => {
    const manager = await readFile(path.join(pluginRoot, 'storage/StorageManager.php'), 'utf8')
    expect(manager.includes('StorageDriver')).toBe(true)
    expect(manager.includes('wp_upload_dir') || manager.includes('update_post_meta')).toBe(false)

    const driverIface = await readFile(path.join(pluginRoot, 'storage/StorageDriver.php'), 'utf8')
    expect(driverIface.includes('function create')).toBe(true)
    expect(driverIface.includes('function read')).toBe(true)
    expect(driverIface.includes('function update')).toBe(true)
    expect(driverIface.includes('function delete')).toBe(true)
    expect(driverIface.includes('function exists')).toBe(true)
    expect(driverIface.includes('function resolve')).toBe(true)

    const config = await readFile(path.join(pluginRoot, 'storage/StorageConfig.php'), 'utf8')
    expect(config.includes("DRIVER_INLINE = 'inline'")).toBe(true)
    expect(config.includes("DRIVER_FILESYSTEM = 'filesystem'")).toBe(true)

    const factory = await readFile(path.join(pluginRoot, 'storage/StorageDriverFactory.php'), 'utf8')
    expect(factory.includes('InlineDatabaseDriver')).toBe(true)
    expect(factory.includes('new FilesystemDriver')).toBe(true)
    // Default path still constructs inline first
    const createBody = factory.slice(factory.indexOf('function create'))
    expect(createBody.indexOf('InlineDatabaseDriver')).toBeLessThan(createBody.indexOf('FilesystemDriver'))

    await access(path.join(pluginRoot, 'storage/FilesystemDriver.php'))

    const repo = await readFile(path.join(pluginRoot, 'services/SessionRepository.php'), 'utf8')
    expect(repo.includes('StorageManager')).toBe(true)
    expect(repo.includes('InlineDatabaseDriver')).toBe(true)
    expect(repo.includes('blob_storage')).toBe(true)
    expect(repo.includes('StorageManager::instance()')).toBe(false)
    expect(/new\s+FilesystemDriver\b/.test(repo)).toBe(false)
  })

  it('ADR-0006 Phase 1.2: storage contracts exist and domain depends on StorageManager only', async () => {
    const contracts = [
      'StorageObject.php',
      'StorageObjectType.php',
      'StorageResult.php',
      'StorageResultStatus.php',
      'StorageException.php',
      'StorageNotFoundException.php',
      'StorageAccessDeniedException.php',
      'StorageConflictException.php',
      'StorageWriteException.php',
      'StorageLifecycle.php',
      'StorageObjectKey.php',
    ]
    for (const name of contracts) {
      const src = await readFile(path.join(pluginRoot, 'storage', name), 'utf8')
      expect(src.length).toBeGreaterThan(50)
    }

    const manager = await readFile(path.join(pluginRoot, 'storage/StorageManager.php'), 'utf8')
    expect(manager.includes('function try_read')).toBe(true)
    expect(manager.includes('function try_create')).toBe(true)
    expect(manager.includes('function try_update')).toBe(true)
    expect(manager.includes('function try_delete')).toBe(true)
    expect(manager.includes('StorageResult')).toBe(true)

    const obj = await readFile(path.join(pluginRoot, 'storage/StorageObject.php'), 'utf8')
    expect(obj.includes('object_key')).toBe(true)
    expect(obj.includes('with_metadata')).toBe(true)
    // with_metadata must keep the same object_key field assignment from $this->object_key
    expect(obj.includes('$this->object_key')).toBe(true)

    const keyGuard = await readFile(path.join(pluginRoot, 'storage/StorageObjectKey.php'), 'utf8')
    expect(keyGuard.includes('assert_relative')).toBe(true)
    expect(keyGuard.includes('absolute')).toBe(true)

    const inline = await readFile(path.join(pluginRoot, 'storage/InlineDatabaseDriver.php'), 'utf8')
    expect(inline.includes('StorageWriteException')).toBe(true)
    expect(inline.includes('new \\RuntimeException')).toBe(false)

    const servicesDir = path.join(pluginRoot, 'services')
    const { readdir } = await import('node:fs/promises')
    const serviceFiles = await readdir(servicesDir)
    for (const name of serviceFiles) {
      if (!name.endsWith('.php')) continue
      const src = await readFile(path.join(servicesDir, name), 'utf8')
      // SessionRepository may construct InlineDatabaseDriver (commerce pin).
      if (name !== 'SessionRepository.php') {
        expect(/new\s+InlineDatabaseDriver\b|InlineDatabaseDriver::/.test(src)).toBe(false)
      }
      expect(/new\s+FilesystemDriver\b|FilesystemDriver::/.test(src)).toBe(false)
    }

    const repo = await readFile(path.join(pluginRoot, 'services/SessionRepository.php'), 'utf8')
    expect(repo.includes('StorageManager')).toBe(true)
  })

  it('INV-7: cart/order preview comes from personalization payload', async () => {
    const cart = await readFile(path.join(pluginRoot, 'services/CartPersistence.php'), 'utf8')
    expect(cart.includes('PreviewPresenter')).toBe(true)
    expect(cart.includes('preview')).toBe(true)

    const order = await readFile(path.join(pluginRoot, 'services/OrderPersistence.php'), 'utf8')
    expect(order.includes('ORDER_PREVIEW_KEY') || order.includes('preview')).toBe(true)
    expect(order.includes('JsonMetaPersistence')).toBe(true)
  })

  it('INV-8: cart line keys and edit button use customization id', async () => {
    const cart = await readFile(path.join(pluginRoot, 'services/CartPersistence.php'), 'utf8')
    expect(cart.includes('customizationId')).toBe(true)
    expect(cart.includes('data-customization-id') || cart.includes('data-eko-edit-customization')).toBe(true)
    expect(cart.includes('unique_key')).toBe(true)

    const routes = await readFile(path.join(pluginRoot, 'rest/Routes.php'), 'utf8')
    expect(routes.includes('customizationId')).toBe(true)
    expect(routes.includes('add_to_cart')).toBe(true)

    const bridge = await readFile(path.join(pluginRoot, 'assets/js/host-bridge.js'), 'utf8')
    expect(bridge.includes('startFromCartEdit')).toBe(true)
    expect(bridge.includes('data-customization-id')).toBe(true)
  })

  it('INV-9: commerce boot must not silently fall back to standalone bootstrap', async () => {
    const app = await read('src/App.tsx')
    expect(app.includes('bootCommerceFromUrl')).toBe(true)
    expect(app.includes('INV-9')).toBe(true)
    expect(app.includes('commerceBootError')).toBe(true)
    expect(app.includes('falling back to standalone')).toBe(false)
    const catchIdx = app.indexOf('.catch(')
    expect(catchIdx).toBeGreaterThanOrEqual(0)
    const catchBlock = app.slice(catchIdx, catchIdx + 800)
    expect(catchBlock.includes('editor.bootstrap()')).toBe(false)
  })

  it('INV-11: critical paths have no TEMP [LOAD]/[EDIT] instrumentation', async () => {
    const files = [
      'src/providers/CompositePersistenceProvider.ts',
      'src/adapters/woocommerce/WooCommercePersistenceProvider.ts',
      'integrations/woocommerce/eko-print-studio/assets/js/host-bridge.js',
    ]
    const banned =
      /TEMP RUNTIME DEBUG|TEMP DEBUG|console\.(log|info|warn|error)\(\s*['"`]\[(LOAD|EDIT)\]/
    for (const file of files) {
      const src = await read(file)
      expect(banned.test(src)).toBe(false)
    }
  })

  it('INV-12: official commerce flow is documented as immutable', async () => {
    const contracts = await read('docs/architecture/CONTRACTS.md')
    expect(contracts.includes('Editor → Save → WooCommerce Persistence → CPT → Cart → Resume')).toBe(
      true,
    )
    const invariants = await read('docs/architecture/invariants.md')
    expect(invariants.includes('INV-12')).toBe(true)
    expect(invariants.includes('Official Flow Immutability')).toBe(true)
    const adr4 = await read('docs/architecture/ADR-0004-official-commerce-flow.md')
    expect(adr4.includes('Editor → Save → WooCommerce Persistence → CPT → Cart → Resume')).toBe(true)
  })

  it('INV-13: host-bridge escapes PDP text before innerHTML', async () => {
    const bridge = await readFile(path.join(pluginRoot, 'assets/js/host-bridge.js'), 'utf8')
    expect(bridge.includes('function escapeHtml')).toBe(true)
    const renderIdx = bridge.indexOf('function renderPdpStatus')
    expect(renderIdx).toBeGreaterThanOrEqual(0)
    const block = bridge.slice(renderIdx, renderIdx + 2200)
    expect(block.includes('var name = escapeHtml')).toBe(true)
    expect(/\+[\s\n\r]*name[\s\n\r]*\+/.test(block)).toBe(true)
    expect(block.includes('+ documentName +') || block.includes('+ state.summary.documentName +')).toBe(
      false,
    )
  })

  it('INV-14 / ADR-0005: PDP START_NEW; Cart/Order RESUME(customizationId) only', async () => {
    const invariants = await read('docs/architecture/invariants.md')
    expect(invariants.includes('INV-14')).toBe(true)
    expect(invariants.includes('Personalization Open Decision')).toBe(true)
    const adr5 = await read('docs/architecture/ADR-0005-start-new-vs-resume.md')
    expect(adr5.includes('START_NEW')).toBe(true)
    expect(adr5.includes('RESUME(customizationId)')).toBe(true)

    const bridge = await readFile(path.join(pluginRoot, 'assets/js/host-bridge.js'), 'utf8')
    // PDP button: URL absent → START_NEW; URL eko_customization_id → RESUME (same openEditorForProduct)
    const startIdx = bridge.indexOf('async function startPersonalization')
    expect(startIdx).toBeGreaterThanOrEqual(0)
    const startBlock = bridge.slice(startIdx, startIdx + 900)
    expect(startBlock.includes('urlCustomizationId')).toBe(true)
    expect(startBlock.includes("openEditorForProduct(productId, '')")).toBe(true)
    expect(startBlock.includes('openEditorForProduct(productId, cid)')).toBe(true)
    // PDP button never setAttribute resume ids (URL is the source of truth)
    const applyIdx = bridge.indexOf('function applyButtonState')
    const applyBlock = bridge.slice(applyIdx, applyIdx + 900)
    expect(applyBlock.includes('urlCustomizationId')).toBe(true)
    expect(applyBlock.includes("removeAttribute('data-customization-id')")).toBe(true)
    expect(applyBlock.includes("setAttribute('data-customization-id'")).toBe(false)
    // Cart Edit → PDP redirect then RESUME(customizationId)
    const cartEditIdx = bridge.indexOf('async function startFromCartEdit')
    const cartEditBlock = bridge.slice(cartEditIdx, cartEditIdx + 1600)
    expect(cartEditBlock.includes('eko_customization_id')).toBe(true)
    expect(cartEditBlock.includes('openEditorForProduct(productId, customizationId)')).toBe(true)

    const admin = await readFile(path.join(pluginRoot, 'assets/js/admin-reopen.js'), 'utf8')
    expect(admin.includes('[data-eko-edit-customization]')).toBe(true)
    expect(admin.includes('params.set(\'customizationId\'')).toBe(true)
    // Must not invent open-by-product without customizationId
    expect(admin.includes('openEditorForProduct(productId, \'\')')).toBe(false)

    const routes = await readFile(path.join(pluginRoot, 'rest/Routes.php'), 'utf8')
    const ctxIdx = routes.indexOf('function product_context')
    expect(ctxIdx).toBeGreaterThanOrEqual(0)
    const ctxBlock = routes.slice(ctxIdx, ctxIdx + 4000)
    expect(ctxBlock.includes('CustomizationResolver::by_id($hint)')).toBe(true)
    expect(ctxBlock.includes("if ($hint !== '')")).toBe(true)
    // START_NEW: empty hint must not call for_product inside product_context
    expect(ctxBlock.includes('CustomizationResolver::for_product')).toBe(false)
    // UX-by-product remains on dedicated endpoint
    expect(routes.includes('function get_product_customization')).toBe(true)
    expect(routes.includes('CustomizationResolver::for_product($product_id)')).toBe(true)
  })
})
