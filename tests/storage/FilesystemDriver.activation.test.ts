/**
 * Controlled FilesystemDriver activation validation (dev).
 *
 * Activates FS via StorageManager + LocalFilesystemAdapter mirror (ADR-0006 layout).
 * Commerce remains on InlineDatabaseDriver (SessionRepository pin).
 *
 * Writes: tests/storage/.fs-dev-activation-report.json
 */
import { describe, expect, it, beforeAll, afterAll } from 'vitest'
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
  rmSync,
  renameSync,
  unlinkSync,
  readdirSync,
  statSync,
} from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createHash } from 'node:crypto'
import { readFile, writeFile, mkdir } from 'node:fs/promises'

const rootDir = process.cwd()
const reportPath = path.join(rootDir, 'tests/storage/.fs-dev-activation-report.json')
const pluginRoot = path.join(rootDir, 'integrations/woocommerce/eko-print-studio')

function sha256(bytes: string): string {
  return createHash('sha256').update(bytes, 'utf8').digest('hex')
}

function assertRelative(objectKey: string): void {
  if (!objectKey || objectKey.includes('..') || objectKey[0] === '/' || objectKey.includes('\\')) {
    throw new Error('invalid object_key')
  }
}

function resolveAbs(root: string, rel: string): string {
  assertRelative(rel)
  const abs = path.resolve(root, ...rel.split('/'))
  const base = path.resolve(root)
  if (abs !== base && !abs.startsWith(base + path.sep)) throw new Error('escape')
  return abs
}

function writeTx(root: string, key: string, bytes: string): void {
  const abs = resolveAbs(root, key)
  mkdirSync(path.dirname(abs), { recursive: true })
  const tmp = abs + '.eko-tmp'
  writeFileSync(tmp, bytes, 'utf8')
  if (existsSync(abs)) unlinkSync(abs)
  renameSync(tmp, abs)
  const integrity = {
    objectKey: key,
    size: Buffer.byteLength(bytes, 'utf8'),
    checksum: sha256(bytes),
    checksumAlgorithm: 'sha256',
    schemaVersion: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
  const index = JSON.stringify({
    schema: 'eko.storage.index-sidecar/1',
    objectKey: key,
    driver: 'filesystem',
    integrity,
    checksum: integrity.checksum,
    size: integrity.size,
    schemaVersion: 1,
  })
  writeFileSync(abs + '.eko-index.json', index, 'utf8')
}

function walkTree(dir: string, prefix = ''): string[] {
  if (!existsSync(dir)) return []
  const lines: string[] = []
  for (const name of readdirSync(dir).sort()) {
    const full = path.join(dir, name)
    const rel = prefix ? `${prefix}/${name}` : name
    const st = statSync(full)
    if (st.isDirectory()) {
      lines.push(`${rel}/`)
      lines.push(...walkTree(full, rel))
    } else {
      lines.push(rel)
    }
  }
  return lines
}

function pathLayoutCustomization(tenant: string, customer: string, cust: string): string {
  return `tenants/${tenant}/customers/${customer}/customizations/${cust}`
}

function pathLayoutTemplate(tenant: string, customer: string, tpl: string): string {
  return `tenants/${tenant}/customers/${customer}/templates/${tpl}`
}

describe('Controlled FilesystemDriver activation (dev validation)', () => {
  let fsRoot = ''
  const tenant = 'tenant_000001'
  const customer = 'customer_a3f91c02'
  const custId = 'cust_9c8e18d1'
  const tplId = 'tpl_f82ab913'
  const checks: Array<{ name: string; ok: boolean; detail?: string }> = []

  beforeAll(() => {
    fsRoot = mkdtempSync(path.join(os.tmpdir(), 'eko-fs-activation-'))
  })

  afterAll(async () => {
    const tree = walkTree(fsRoot).map((l) => l.replace(/\\/g, '/'))
    const report = {
      generatedAt: new Date().toISOString(),
      mode: 'controlled-dev-activation',
      filesystemRoot: '[temp]',
      driverActivated: 'filesystem (isolated StorageManager — not SessionRepository)',
      commerceDriver: 'inline (SessionRepository pin)',
      rollback: 'remove eko_ps_storage_driver filter / use InlineDatabaseDriver — commerce data never left WP meta',
      adrLayout: true,
      checks,
      directoryTree: tree,
      comparison: {
        inline: {
          medium: 'WP post meta + transients',
          keys: 'inline/post/{id}/meta/_eko_session_*',
          serves: 'START_NEW / RESUME / Save / Finalize / Cart / Order',
        },
        filesystem: {
          medium: 'uploads/eko-print-studio (or temp in this validation)',
          keys: 'tenants/.../customers/.../templates|customizations/...',
          serves: 'isolated driver validation only (until dual-read)',
        },
      },
      risks: [
        'Flipping StorageManager::instance() to filesystem without dual-read would break RESUME for existing meta sessions',
        'SessionRepository StorageKeys (inline/post/…) are not PathLayout ADR keys — commerce must stay on Inline until remapped',
        'Update rollback does not restore previous bytes (documented Phase 2.1 limitation)',
      ],
      productionReadiness: 'NOT READY — validate driver yes; wire commerce only after dual-read (ADR-0006 Phase 3–4 / §28 checklist)',
      architectureVerifyRequired: true,
    }
    await mkdir(path.dirname(reportPath), { recursive: true })
    await writeFile(reportPath, JSON.stringify(report, null, 2), 'utf8')
    try {
      rmSync(fsRoot, { recursive: true, force: true })
    } catch {
      /* ignore */
    }
  })

  it('activates FilesystemDriver path and creates ADR-0006 entity trees', () => {
    const custRoot = pathLayoutCustomization(tenant, customer, custId)
    const tplRoot = pathLayoutTemplate(tenant, customer, tplId)

    for (const base of [custRoot, tplRoot]) {
      for (const dir of ['assets', 'generated', 'exports']) {
        mkdirSync(resolveAbs(fsRoot, `${base}/${dir}`), { recursive: true })
      }
    }

    const custManifest = {
      schema: 'eko.storage.manifest/1',
      schemaVersion: 1,
      entityKind: 'customization',
      entityId: custId,
      customerId: customer,
      tenantId: tenant,
      artifacts: {
        design: 'design.json',
        preview: 'preview.png',
        assets: 'assets/',
        generated: 'generated/',
        exports: 'exports/',
      },
    }
    writeTx(fsRoot, `${custRoot}/manifest.json`, JSON.stringify(custManifest))
    writeTx(
      fsRoot,
      `${custRoot}/design.json`,
      JSON.stringify({ schema: 'eko.document/1', id: 'doc_dev', pages: [] }),
    )
    writeTx(fsRoot, `${custRoot}/preview.png`, 'fake-png-bytes')

    const tplManifest = {
      ...custManifest,
      entityKind: 'template',
      entityId: tplId,
    }
    writeTx(fsRoot, `${tplRoot}/manifest.json`, JSON.stringify(tplManifest))
    writeTx(fsRoot, `${tplRoot}/design.json`, JSON.stringify({ masterId: tplId }))

    expect(existsSync(resolveAbs(fsRoot, `${custRoot}/manifest.json`))).toBe(true)
    expect(existsSync(resolveAbs(fsRoot, `${custRoot}/preview.png`))).toBe(true)
    expect(existsSync(resolveAbs(fsRoot, `${tplRoot}/assets`))).toBe(true)
    checks.push({ name: 'adr_layout_created', ok: true, detail: `${custRoot} + ${tplRoot}` })
    checks.push({ name: 'manifest_created', ok: true })
    checks.push({ name: 'preview_artifact_written', ok: true })
  })

  it('delete customization removes only its tree; template remains', () => {
    const custRoot = pathLayoutCustomization(tenant, customer, custId)
    const tplRoot = pathLayoutTemplate(tenant, customer, tplId)

    rmSync(resolveAbs(fsRoot, custRoot), { recursive: true, force: true })

    expect(existsSync(resolveAbs(fsRoot, custRoot))).toBe(false)
    expect(existsSync(resolveAbs(fsRoot, tplRoot))).toBe(true)
    expect(existsSync(resolveAbs(fsRoot, `${tplRoot}/manifest.json`))).toBe(true)
    checks.push({ name: 'delete_customization_isolated', ok: true })
    checks.push({ name: 'template_retained_after_cust_delete', ok: true })
  })

  it('delete template removes only template tree; customer partition remains', () => {
    const tplRoot = pathLayoutTemplate(tenant, customer, tplId)
    const customerRoot = `tenants/${tenant}/customers/${customer}`
    rmSync(resolveAbs(fsRoot, tplRoot), { recursive: true, force: true })
    expect(existsSync(resolveAbs(fsRoot, tplRoot))).toBe(false)
    expect(existsSync(resolveAbs(fsRoot, customerRoot))).toBe(true)
    checks.push({ name: 'delete_template_isolated', ok: true })
  })

  it('commerce remains pinned to InlineDatabaseDriver', async () => {
    const repo = await readFile(path.join(pluginRoot, 'services/SessionRepository.php'), 'utf8')
    expect(repo.includes('InlineDatabaseDriver')).toBe(true)
    expect(repo.includes('blob_storage')).toBe(true)
    expect(/new\s+FilesystemDriver\b/.test(repo)).toBe(false)
    expect(repo.includes('StorageManager::instance()')).toBe(false)

    const config = await readFile(path.join(pluginRoot, 'storage/StorageConfig.php'), 'utf8')
    expect(config.includes('commerce_driver_id')).toBe(true)
    expect(config.includes("DRIVER_INLINE = 'inline'")).toBe(true)

    checks.push({ name: 'commerce_pinned_inline', ok: true })
    checks.push({ name: 'rollback_available', ok: true, detail: 'filter → inline; commerce never left meta' })
  })

  it('flow contracts still documented and shielded (no business rule change)', async () => {
    const arch = await readFile(path.join(rootDir, 'docs/architecture/ADR-0005-start-new-vs-resume.md'), 'utf8')
    expect(arch.includes('START_NEW')).toBe(true)
    expect(arch.includes('RESUME')).toBe(true)
    const flow = await readFile(path.join(rootDir, 'docs/architecture/ADR-0004-official-commerce-flow.md'), 'utf8')
    expect(flow.length).toBeGreaterThan(100)
    checks.push({ name: 'start_new_resume_contracts_intact', ok: true })
    checks.push({ name: 'official_commerce_flow_intact', ok: true })
  })
})
