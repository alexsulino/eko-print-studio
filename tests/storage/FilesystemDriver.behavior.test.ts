/**
 * Behavioral mirror of LocalFilesystemAdapter + FilesystemDriver rules (no PHP required).
 * Complements filesystem-driver.harness.php when `php` is unavailable.
 */
import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
  rmSync,
  renameSync,
  unlinkSync,
  statSync,
} from 'node:fs'
import path from 'node:path'
import os from 'node:os'

function assertRelative(objectKey: string): void {
  if (!objectKey) throw new Error('empty')
  if (objectKey[0] === '/' || /^[A-Za-z]:[\\/]/.test(objectKey)) throw new Error('absolute')
  if (objectKey.includes('..')) throw new Error('traversal')
}

function resolveAbsolute(root: string, relativePath: string): string {
  assertRelative(relativePath)
  const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+/, '')
  const candidate = path.resolve(root, ...normalized.split('/'))
  const rootResolved = path.resolve(root)
  if (candidate !== rootResolved && !candidate.startsWith(rootResolved + path.sep)) {
    throw new Error('escapes root')
  }
  return candidate
}

function atomicWrite(root: string, relativePath: string, bytes: string): void {
  const abs = resolveAbsolute(root, relativePath)
  mkdirSync(path.dirname(abs), { recursive: true })
  const tmp = abs + '.eko-tmp'
  writeFileSync(tmp, bytes, 'utf8')
  renameSync(tmp, abs)
  const verify = readFileSync(abs, 'utf8')
  if (verify !== bytes) {
    unlinkSync(abs)
    throw new Error('post-write validation failed')
  }
  const index = abs + '.eko-index.json'
  const indexJson = JSON.stringify({ objectKey: relativePath, bytes: bytes.length })
  writeFileSync(index + '.tmp', indexJson, 'utf8')
  renameSync(index + '.tmp', index)
}

describe('FilesystemDriver behavioral mirror (Node)', () => {
  let root = ''

  beforeEach(() => {
    root = mkdtempSync(path.join(os.tmpdir(), 'eko-fs-'))
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  it('creates, reads, updates, deletes under layout path', () => {
    const key =
      'tenants/tenant_000001/customers/customer_a3f91c02/customizations/cust_9c8e18d1/design.json'
    atomicWrite(root, key, JSON.stringify({ hello: 'world' }))
    expect(JSON.parse(readFileSync(resolveAbsolute(root, key), 'utf8')).hello).toBe('world')

    atomicWrite(root, key, JSON.stringify({ hello: 'updated' }))
    expect(JSON.parse(readFileSync(resolveAbsolute(root, key), 'utf8')).hello).toBe('updated')
    expect(existsSync(resolveAbsolute(root, key))).toBe(true)

    unlinkSync(resolveAbsolute(root, key))
    unlinkSync(resolveAbsolute(root, key + '.eko-index.json'))
    expect(existsSync(resolveAbsolute(root, key))).toBe(false)
  })

  it('rejects path traversal and absolute keys', () => {
    expect(() => assertRelative('../etc/passwd')).toThrow()
    expect(() => assertRelative('/etc/passwd')).toThrow()
    expect(() => resolveAbsolute(root, 'tenants/../../outside.txt')).toThrow()
  })

  it('keeps object_key path immutable across update (same relative key)', () => {
    const key = 'tenants/tenant_000001/customers/customer_x/customizations/cust_y/preview.png'
    atomicWrite(root, key, 'v1')
    const before = resolveAbsolute(root, key)
    atomicWrite(root, key, 'v2')
    const after = resolveAbsolute(root, key)
    expect(after).toBe(before)
    expect(readFileSync(after, 'utf8')).toBe('v2')
  })

  it('creates entity layout dirs for assets/generated/exports + manifest', () => {
    const entity =
      'tenants/tenant_000001/customers/customer_a3f91c02/customizations/cust_9c8e18d1'
    for (const dir of ['assets', 'generated', 'exports']) {
      mkdirSync(resolveAbsolute(root, `${entity}/${dir}`), { recursive: true })
    }
    const manifest = {
      schema: 'eko.storage.manifest/1',
      entityKind: 'customization',
      entityId: 'cust_9c8e18d1',
    }
    atomicWrite(root, `${entity}/manifest.json`, JSON.stringify(manifest))
    expect(statSync(resolveAbsolute(root, `${entity}/assets`)).isDirectory()).toBe(true)
    expect(JSON.parse(readFileSync(resolveAbsolute(root, `${entity}/manifest.json`), 'utf8')).schema).toBe(
      'eko.storage.manifest/1',
    )
  })
})
