/**
 * FilesystemDriver contract tests (ADR-0006 Phase 2).
 * Runs the PHP harness when `php` is available; otherwise asserts source contracts.
 */
import { describe, expect, it } from 'vitest'
import { access, readFile } from 'node:fs/promises'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const root = process.cwd()
const pluginStorage = path.join(root, 'integrations/woocommerce/eko-print-studio/storage')
const harness = path.join(root, 'tests/storage/filesystem-driver.harness.php')

describe('FilesystemDriver (Phase 2)', () => {
  it('source files exist and implement StorageDriver surface', async () => {
    for (const name of [
      'FilesystemDriver.php',
      'FilesystemAdapter.php',
      'LocalFilesystemAdapter.php',
      'WordPressFilesystemAdapter.php',
      'PathLayout.php',
      'StorageManifest.php',
    ]) {
      await access(path.join(pluginStorage, name))
    }

    const driver = await readFile(path.join(pluginStorage, 'FilesystemDriver.php'), 'utf8')
    for (const m of ['function create', 'function read', 'function update', 'function delete', 'function exists', 'function resolve']) {
      expect(driver.includes(m)).toBe(true)
    }
    expect(driver.includes('StorageConflictException')).toBe(true)
    expect(driver.includes('StorageNotFoundException')).toBe(true)
    expect(driver.includes('StorageWriteException')).toBe(true)
    expect(driver.includes('StorageIntegrity') || driver.includes('INDEX_SUFFIX')).toBe(true)
    expect(driver.includes('ensure_entity_root')).toBe(true)
    expect(driver.includes('eko-fs://')).toBe(true)

    const adapter = await readFile(path.join(pluginStorage, 'LocalFilesystemAdapter.php'), 'utf8')
    expect(adapter.includes('Path escapes storage root') || adapter.includes('escapes storage root')).toBe(true)
    expect(adapter.includes('assert_relative')).toBe(true)

    const layout = await readFile(path.join(pluginStorage, 'PathLayout.php'), 'utf8')
    expect(layout.includes('tenants/')).toBe(true)
    expect(layout.includes('customers/')).toBe(true)
    expect(layout.includes('templates/')).toBe(true)
    expect(layout.includes('customizations/')).toBe(true)

    const config = await readFile(path.join(pluginStorage, 'StorageConfig.php'), 'utf8')
    expect(config.includes("DRIVER_INLINE = 'inline'")).toBe(true)
    expect(config.includes("DRIVER_FILESYSTEM = 'filesystem'")).toBe(true)

    const factory = await readFile(path.join(pluginStorage, 'StorageDriverFactory.php'), 'utf8')
    expect(factory.includes('InlineDatabaseDriver')).toBe(true)
    expect(factory.includes('new FilesystemDriver')).toBe(true)
  })

  it('default driver remains inline (no auto filesystem)', async () => {
    const config = await readFile(path.join(pluginStorage, 'StorageConfig.php'), 'utf8')
    // First assignment in driver_id must default to INLINE
    const body = config.slice(config.indexOf('function driver_id'))
    const inlineIdx = body.indexOf('DRIVER_INLINE')
    const fsIdx = body.indexOf('DRIVER_FILESYSTEM')
    expect(inlineIdx).toBeGreaterThanOrEqual(0)
    expect(inlineIdx).toBeLessThan(fsIdx === -1 ? Number.MAX_SAFE_INTEGER : fsIdx)

    const manager = await readFile(path.join(pluginStorage, 'StorageManager.php'), 'utf8')
    expect(manager.includes('wp_upload_dir')).toBe(false)
    expect(manager.includes('new FilesystemDriver')).toBe(false)
    expect(manager.includes('function health_check')).toBe(true)
  })

  it('PHP harness: CRUD, path security, manifest, normalized errors', () => {
    const probe = spawnSync('php', ['-v'], { encoding: 'utf8' })
    if (probe.status !== 0) {
      // CI without PHP: structural tests above still protect the contract.
      expect(probe.status !== 0).toBe(true)
      return
    }

    const run = spawnSync('php', [harness], { encoding: 'utf8', cwd: root })
    expect(run.status, run.stderr || run.stdout).toBe(0)
    const json = JSON.parse(run.stdout) as { ok: boolean; cases: Array<{ name: string; ok: boolean }> }
    expect(json.ok).toBe(true)
    const names = json.cases.map((c) => c.name)
    for (const required of [
      'create',
      'read',
      'update',
      'delete',
      'not_found',
      'path_invalid',
      'object_key_immutable',
      'conflict',
      'normalized_error',
      'manifest_layout',
    ]) {
      expect(names).toContain(required)
    }
  })
})
