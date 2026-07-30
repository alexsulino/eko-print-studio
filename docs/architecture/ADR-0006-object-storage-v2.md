# ADR-0006 — Object Storage v2 (Driver architecture)

**Status:** Completed (frozen)  
**Date:** 2026-07-29  
**Accepted:** 2026-07-29  
**Completed:** 2026-07-30  
**Deciders:** Architecture / Product  
**Related:** [ADR-0002](./ADR-0002-wordpress-json-persistence.md) · [ADR-0003](./ADR-0003-known-limitations.md) · [ADR-0004](./ADR-0004-official-commerce-flow.md) · [CONTRACTS](./CONTRACTS.md) · [FUTURE_IMPROVEMENTS](./FUTURE_IMPROVEMENTS.md) · [Checkpoint](../checkpoints/2026-07-30-storage-v2-completed.md)  
**Must not change without a replacement ADR** (or explicit product-driven migration version)

## Official status (closure)

| Field | Value |
|-------|--------|
| **Storage v2** | **Completed** |
| **Runtime** | `InlineDatabaseDriver` |
| **FilesystemDriver** | Implemented (**Dormant**) |
| **Activation** | Future version only |
| **Migration** | Not planned for current release |

O Storage v2 encontra-se arquiteturalmente concluído e congelado. Novas alterações somente deverão ocorrer mediante necessidade real de produto ou uma futura versão de migração.

---

## Non-goals (this ADR and delivered scope)

This decision **does not** change:

- START_NEW / RESUME / Save / Finalize  
- WooCommerce commerce flow (ADR-0004)  
- SDK, Renderer, EkoDocument, Export, Preview generation  
- REST contracts (`eko.persistence.*`, `eko.commerce.*`)  
- Cart, Orders, Admin public contracts  
- Current persistence medium for commerce (CPT meta blobs, cart/order meta, transients)  

**No migration in the current release.** Commerce remains on InlineDatabaseDriver. FilesystemDriver stays dormant.

---

## 1. Motivation

Eko Print Studio must eventually support thousands of customers, templates, and customizations with organized backup, tree-level cleanup, and optional object stores (local disk, S3, Azure, MinIO, etc.).

Today, large artifacts (especially raster `preview.png` as base64 data URLs and `documentJson`) live **inline in WordPress meta**. That scales poorly for DB size, backup granularity, and orphan cleanup — but it is **stable** and protected by ADR-0002 (`JsonMetaPersistence`).

We need a **storage architecture** that can grow without destabilizing the commerce runtime.

---

## 2. Problem (current state)

| Fact | Implication |
|------|-------------|
| No `uploads/eko-print-studio/` content tree exists | Storage v2 is a **new** surface, not a folder reorganization |
| Sessions / documents / previews are JSON blobs in CPT / cart / order meta | DB holds identity **and** bytes |
| `preview.filename = 'preview.png'` is logical only | Bytes are `data:` URLs, not files |
| No central filesystem API | Future disk I/O must not be scattered (`mkdir` / `unlink` / …) |
| TS `StorageProvider` is a KV interface | Must **not** be overloaded as object storage |

Root issue: **index and payload share the same medium** (WordPress meta). Scaling requires separating them without breaking ADR-0002/0004.

---

## 3. Objectives

1. **DB = index** — identity, relationships, **relative** location refs, minimal metadata.  
2. **Object store = bytes** — design, preview, assets, generated, exports (via drivers).  
3. **Single façade** — all object I/O through `StorageManager`.  
4. **Pluggable drivers** — Inline DB (current), Filesystem, later S3/Azure/MinIO/Cloud.  
5. **Multi-tenant paths from day one** — even with one tenant.  
6. **Customer ownership** — templates and customizations belong to the customer; cart/order only reference.  
7. **Templates ≠ Customizations** — separate directory trees and lifecycles.  
8. **WP-agnostic manager** — WordPress only inside a filesystem adapter used by `FilesystemDriver`.  
9. **Garbage collector** — audit → report → **manual approval** → delete; never auto-delete.  
10. **Phased adoption** — architecture → drivers → flag → optional migration → retire legacy.  
11. **Zero runtime change** until an explicit wire-up phase.

---

## 4. Requirements

### Functional (future phases; designed now)

- Resolve keys from permanent opaque IDs (`tenant_*`, `customer_*`, `tpl_*`, `cust_*`, `asset_*`).  
- Put / get / exists / delete / copy / move objects and directories.  
- Cascade delete by customer / template / customization directory.  
- Driver selection via configuration (not hard-coded in business code).  
- Per-entity `manifest.json` describing contained artifacts (documented now; implemented later).

### Non-functional

- No regression of existing commerce or editor flows.  
- Coexistence: legacy inline blobs and object refs can dual-read later.  
- Rollback: feature flag off → identical to pre–Storage v2 behavior.  
- Core/plugin portability: `StorageManager` has no direct WordPress API calls.  
- Index stores **relative object keys only** — never absolute OS paths.

### Explicit prohibitions (all phases unless a replacement ADR)

- Business code calling `mkdir`, `rmdir`, `unlink`, `rename`, `copy`, `file_put_contents`, `fopen` for content storage.  
- Customer **names** as directory segments.  
- Sharing one directory between templates and customizations.  
- Storing **absolute** filesystem paths in the database/index.  
- Automatic orphan **deletion** (GC may only audit/report/mark until human approval).  
- Migrating or moving existing meta blobs in Phase 1–2.  
- WooCommerce / Cart / Order owning storage trees.  
- Business code depending on customer **name**, product **name**, **slug**, or **title** for storage location.  
- Renaming folders manually or moving objects outside `StorageManager` → `StorageDriver` → index update.

---

## 5. Alternatives considered

| Alternative | Pros | Cons | Verdict |
|-------------|------|------|---------|
| **A.** Keep meta blobs forever | Zero work | DB bloat; weak backup/cleanup | Reject as long-term sole strategy |
| **B.** Immediate FS migration | Fast path to disk | High regression risk; breaks ADR-0002 surfaces | Reject |
| **C.** Backend naming (`LegacyInlineBackend` / `FilesystemV2Backend`) | Simple dual store | “Backend” conflates with persistence backends; weak cloud story | Superseded by Drivers |
| **D.** WP Media Library only | Familiar WP UX | Weak multi-tenant layout; coupling; hard cascade delete; WP becomes owner | Reject as primary |
| **E.** Driver + StorageManager + adapters (this ADR) | Pluggable; WP-isolated; phased; GC-ready | More types upfront | **Chosen** |
| **F.** Overload TS `StorageProvider` | One name | KV ≠ object store; wrong layer | Reject |

---

## 6. Decision — architecture chosen

Adopt **Object Storage v2** as a **decoupled subsystem**:

```text
Business / Persistence (UNCHANGED)
        │
        │  (no calls until later opt-in phase)
        ▼
  StorageManager          ← façade; depends only on StorageDriver
        │
        ▼
  StorageDriver (interface)
        │
   ┌────┼────────────┬─────────────┬──────────────┐
   ▼    ▼            ▼             ▼              ▼
 Inline  Filesystem  S3Driver   AzureDriver   MinIO / Cloud…
 DatabaseDriver
   │
   └─ (represents current “bytes in meta” world — no FS writes)

 FilesystemDriver
        │
        ▼
 WordPressFilesystemAdapter   ← only place that may call wp_upload_dir / WP FS APIs
        │
        ▼
   Physical disk under uploads/eko-print-studio/…
```

**Why superior to “Backend” dual-store alone**

1. **Driver** matches industry object-storage vocabulary and future cloud drivers.  
2. `StorageManager` never imports concrete drivers — factory/config injects `StorageDriver`.  
3. **InlineDatabaseDriver** documents current runtime honestly (bytes still in DB) without pretending files exist.  
4. **WordPressFilesystemAdapter** keeps WP out of the manager — Core can later host the same manager with a Node/POSIX adapter.  
5. Multi-tenant + template/customization split is path policy (`PathLayout`), not scattered string joins.  
6. Ownership, relative keys, manifests, and GC approval gates are fixed early — hard to retrofit later.  

**Default until Feature Flag phase:** runtime continues to ignore StorageManager for persistence. When introduced, default driver remains **InlineDatabaseDriver** (behavioral no-op for FS; index-compatible API).

---

## 7. Ownership Model

**Physical owner of files is the Customer** (under a Tenant). Commerce entities only **reference**.

```text
Customer                          ← root owner of the storage tree
├── Templates
│   ├── Design (template.json / design)
│   ├── Preview
│   ├── assets/                   ← user-uploaded
│   ├── generated/                ← system-produced
│   └── exports/                  ← production-bound
└── Customizations
    ├── Design (design.json)
    ├── Preview
    ├── assets/
    ├── generated/
    └── exports/
```

### Ownership rules (normative)

| Entity | Owns files? | Role |
|--------|-------------|------|
| **Customer** | **Yes** — root owner | Owns all templates and customizations under its tree |
| **Template** | Belongs to Customer | Lifecycle independent of customizations; subtree under `templates/` |
| **Customization** | Belongs to Customer | Lifecycle independent of templates; subtree under `customizations/` |
| **Order (WooCommerce)** | **No** | References `customization_id` / object keys only |
| **Cart** | **No** | References only |
| **WooCommerce / WordPress host** | **No** | Never the owner of Eko object trees; may host disk via adapter only |

### Cascade (ownership-driven)

- Delete **Customer** → remove entire `customer_*` tree (all templates + customizations + assets/generated/exports).  
- Delete **Template** → remove that `tpl_*` / `template_*` tree only.  
- Delete **Customization** → remove that `cust_*` tree only.  
- Delete/cancel **Order** or clear **Cart** → **must not** delete storage objects by itself (reference-only). Cleanup is an explicit product/GC decision.

Tenant is a **partition**, not a substitute for Customer ownership. Files still hang under `customers/customer_*`.

---

## 8. Relative object keys (architectural rule)

**Never store absolute filesystem paths in the index or in business payloads.**

| Forbidden in DB / index | Required |
|-------------------------|----------|
| `/home/…/wp-content/uploads/eko-print-studio/…` | Relative key from storage root |
| `C:\…\uploads\…` | Portable across hosts and drivers |
| Driver-specific URIs as the only stored locator without a relative key | Relative `object_key` is canonical |

**Canonical stored form (examples):**

```text
tenants/tenant_000001/customers/customer_000154/customizations/cust_9c8e18d1
tenants/tenant_000001/customers/customer_000154/templates/tpl_f82ab913
```

**Resolution of physical location** (absolute path, `s3://`, CDN URL, etc.) is the **exclusive responsibility of the `StorageDriver`** (via adapter when needed).  
`PathLayout` emits relative keys only.  
`StorageManager` passes relative keys to the driver — never absolute OS paths.

Index field name: prefer **`object_key`** (relative). The name `filesystem_path` in earlier drafts means the same relative key — **not** an absolute path. Absolute paths must not be persisted.

---

## 9. Object Identity and Immutability

Prefer **permanent, opaque IDs**. Avoid sequential IDs when allocating new storage entities.

| Kind | Prefix | Example | Notes |
|------|--------|---------|-------|
| Tenant | `tenant_` | `tenant_000001` | May encode stable site/blog mapping; padding OK for single-tenant |
| Customer | `customer_` | `customer_a3f91c02` | Opaque preferred; never display name |
| Template | `tpl_` | `tpl_f82ab913` | Opaque; layout segment uses this id |
| Customization | `cust_` | `cust_9c8e18d1` | Opaque; aligns with future permanent customization ids |
| Asset | `asset_` | `asset_8fd91aa3` | Opaque; files under `assets/` |

### Immutability of logical physical identity

After a storage object is created, its **logical physical identity never changes**.

Examples of immutable identities:

```text
cust_9c8e18d1
tpl_f82ab913
asset_8fd91aa3
```

The associated relative `object_key` (entity root key derived from these ids) **remains the same** even when:

- the customer **display name** changes;  
- the template **title/name** changes;  
- the WooCommerce **product** name, slug, or SKU changes;  
- any other **commercial / marketing** metadata changes.

Display names, product titles, and slugs are **labels** — never identity, never path segments, never index keys.

### Business code must use permanent IDs only

No business / commerce / editor code may depend on the following to locate or own storage objects:

- customer name  
- product name  
- slug  
- title  

**Only permanent opaque IDs** (`customer_*`, `tpl_*`, `cust_*`, `asset_*`, `tenant_*`) and the relative `object_key` derived from them.

### Object movement (no ad-hoc relocation)

**No physical movement may occur directly.**

Forbidden:

- renaming a folder manually on disk;  
- changing paths inside business / commerce / editor code;  
- moving or copying content files outside the storage façade.

Any future relocation **must** go through:

```text
StorageManager
    ↓
StorageDriver
    ↓
Index update (object_key / status)
```

Until such an operation exists and is explicitly invoked, objects stay at their original relative key. Relocations that would break immutability of the entity id itself are out of scope; moving between keys (rare, operational) still requires manager + driver + index and must not be driven by display-name changes.

### Additional identity rules

1. Entity IDs are **immutable** once assigned.  
2. IDs are **opaque** to clients (no meaning in sequential order).  
3. PathLayout / directory segments use these IDs only — never human-readable names.  
4. Existing commerce `customizationId` / session ids remain governed by ADR-0004/0005 until a dedicated identity ADR; Storage v2 **layout** is ready for opaque `cust_*` keys. Mapping from today’s ids → storage ids is a Phase 4 concern, not Phase 1.  
5. Reject sequential-only schemes (`cust_001`, `cust_002`) for new allocations when a random/opaque generator is available.

---

## 9a. Domain concepts vs physical layout names

Storage v2 distinguishes **domain concepts** from **optional physical directory labels**.

| Domain concept | Meaning | Typical physical segment (FilesystemDriver) |
|----------------|---------|-----------------------------------------------|
| **Tenant** | Isolation partition (e.g. site/store) | `tenants/` |
| **Customer** | Root **owner** of templates and customizations | `customers/` |
| **Template** | Master design owned by a Customer | `templates/` |
| **Customization** | Personalization instance owned by a Customer | `customizations/` |

### Rules

1. Domain concepts are **normative** for ownership, index fields, GC, and cascade delete.  
2. Physical folder names (`tenants/`, `customers/`, …) are the **default FilesystemDriver encoding** of those concepts — not a hard dependency of the architecture.  
3. Other drivers (S3, Azure, MinIO, Inline) may encode the same concepts as **key prefixes** or metadata without a real directory tree.  
4. Business code reasons about **Tenant / Customer / Template / Customization** and opaque ids — never about “whatever the folder happens to be named on this host.”  
5. Changing a physical segment spelling in a future driver still requires PathLayout + index consistency; it does **not** redefine the domain model.

---

## 10. Object manifest (documented — not implemented now)

Each template or customization root **shall** eventually contain a `manifest.json` that lists contained artifacts and schema version.

**Example shape (illustrative):**

```json
{
  "schema": "eko.storage.manifest/1",
  "entityKind": "customization",
  "entityId": "cust_9c8e18d1",
  "customerId": "customer_a3f91c02",
  "tenantId": "tenant_000001",
  "revision": 1,
  "artifacts": {
    "design": "design.json",
    "preview": "preview.png",
    "assets": "assets/",
    "generated": "generated/",
    "exports": "exports/"
  },
  "createdAt": "2026-07-29T00:00:00.000Z",
  "updatedAt": "2026-07-29T00:00:00.000Z"
}
```

### Rules

- Manifest is the **inventory** of the object directory — not a second source of truth for commerce lifecycle.  
- Index `object_key` points at the entity root (directory prefix); manifest enumerates children.  
- **Do not implement** manifest writers/readers in Phase 1–2 unless needed for driver tests with fixtures.  
- Schema version (`eko.storage.manifest/1`) evolves independently of `eko.commerce.*` contracts.

---

## 11. Directory responsibility separation

Under each template or customization entity root, directories have **exactly one job**:

| Directory | Responsibility | Examples |
|-----------|----------------|----------|
| **`assets/`** | Files **uploaded by the user** (inputs) | Images, fonts uploaded in the editor |
| **`generated/`** | Files **produced by the system** (derived) | Intermediate rasters, thumbnails, processed derivatives |
| **`exports/`** | Files destined for **production / delivery** | Print-ready packages, final export bundles |

Additional root files (not mixed into the three folders):

| File | Role |
|------|------|
| `manifest.json` | Inventory + schema version |
| `design.json` (or template design file) | Authoritative design document on disk (future) |
| `preview.png` | Official preview artifact (may also be listed under generated policy later; canonical name stays at entity root for discoverability unless manifest relocates it) |

**Must not:** put user uploads in `generated/` or `exports/`; put production packages in `assets/`; share one folder for templates and customizations.

---

## 12. Component diagram

```text
┌─────────────────────────────────────────────────────────────────┐
│  Commerce / Editor / REST / SessionRepository (ADR-0004 zone)   │
│  ← zero dependency on Storage v2 until explicit wire-up         │
│  Cart / Order = references only (never file owners)             │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│  Storage v2 (decoupled)                                         │
│                                                                 │
│  StorageManager                                                 │
│    createTenant / createCustomer / createTemplate /             │
│    createCustomization / delete* / putObject / getObject /      │
│    exists / move / copy / resolveKey / ensureDirectory          │
│         │                                                       │
│         ▼                                                       │
│  StorageDriver                                                  │
│    put, get, delete, exists, copy, move,                        │
│    ensureDirectory, removeDirectory, resolveUri                 │
│    (absolute path / cloud URI resolution happens HERE)          │
│         │                                                       │
│  PathLayout → relative object_key only                          │
│  StorageIndex → relative object_key + ownership ids             │
│  StorageGarbageCollector → Audit → Report → Manual → Delete     │
│  Future: StorageLock (reserved — see §17)                       │
└─────────────────────────────────────────────────────────────────┘
```

---

## 13. Interfaces (contract sketch — implement in Phase 1+/2; not in this ADR)

Names are normative for implementation; signatures may gain typed value objects without changing intent.

### `StorageDriver`

```text
interface StorageDriver {
  readonly id: string   // 'inline-db' | 'filesystem' | 's3' | …

  put(key: string, bytes: binary, options?: WriteOptions): Result
  get(key: string): binary | null
  delete(key: string): Result
  exists(key: string): bool
  copy(fromKey: string, toKey: string): Result
  move(fromKey: string, toKey: string): Result
  ensureDirectory(keyPrefix: string): Result
  removeDirectory(keyPrefix: string): Result   // recursive
  resolveUri(key: string): string | null       // public/absolute URI; not stored in index
}
```

Keys are always **relative object keys**.

### `StorageManager`

- Depends on **`StorageDriver` only** (+ `PathLayout`).  
- **Must not** call WordPress APIs.  
- **Must not** import concrete driver classes.  
- **Must not** persist absolute paths.  
- Orchestrates domain operations respecting **Customer ownership** and directory roles (`assets` / `generated` / `exports`).

### Drivers

| Driver | Responsibility |
|--------|----------------|
| `InlineDatabaseDriver` | Compatibility: no content FS writes; documents bytes-in-meta until migration |
| `FilesystemDriver` | Relative keys ↔ paths under layout root via `FilesystemAdapter` |
| `S3Driver` / `AzureDriver` / `MinIODriver` / `CloudStorageDriver` | Future; same interface |

### `FilesystemAdapter`

```text
interface FilesystemAdapter {
  absoluteRoot(): string          // runtime only — never written to DB
  write(relativePath, bytes): void
  read(relativePath): bytes | null
  delete(relativePath): void
  mkdir(relativePath): void
  rmdirRecursive(relativePath): void
  exists(relativePath): bool
  rename(from, to): void
  copy(from, to): void
}
```

- `WordPressFilesystemAdapter` — uses `wp_upload_dir()` (or equivalent) **only here**.  
- Adapter may compute absolute paths **in memory** for I/O; those absolutes are never index fields.

### `PathLayout`

Pure functions: ownership ids + kind → **relative** `object_key`.  
No I/O. No WP. No driver knowledge.

### `StorageIndex` (logical schema — not a WP table in Phase 1)

| Field | Role |
|-------|------|
| `id` | Stable storage object / artifact id (opaque) |
| `tenant_id` | Multi-tenant partition |
| `customer_id` | **Owner** (root) |
| `template_id` | When kind = template |
| `customization_id` | When kind = customization |
| `driver_id` | Which driver owns bytes |
| `object_key` | **Relative** location only |
| `status` | active / pending_delete / orphan_marked / … |
| `created_at` / `updated_at` | Audit |
| `content_hash` | Optional integrity |

**Never** store large document/preview blobs in the index when a driver can hold them.  
**Never** store absolute paths.

Until a wire-up phase, the **existing CPT meta remains the live store**; this schema is the target index shape for dual-read/migration.

---

## 14. Garbage Collector (architecture only — not implemented)

The GC **never deletes files automatically**.

### Required flow

```text
Audit
  ↓
Report
  ↓
Manual approval
  ↓
Delete (via StorageManager only)
```

### Audit checks

1. **Index → store:** for each index row, does `driver.exists(object_key)`? If not → mark `missing_object`.  
2. **Store → index:** for objects under a tenant prefix (when the driver supports listing), is there an index row? If not → mark `orphan_object`.

### Rules

- First GC capability = **audit + report + mark** only.  
- Deletion requires **human/admin approval** (and later an explicit product policy).  
- GC must respect **ownership** (never delete because an order was refunded unless policy says so).  
- Cart/Order reference loss ≠ automatic file delete.  
- Implementing auto-delete requires a **replacement or addendum ADR**.

---

## 15. Class responsibilities

| Class | Responsibility | Must not |
|-------|----------------|----------|
| `StorageManager` | Domain façade; relative keys via `PathLayout`; ownership ops | Know WP; know concrete drivers; own commerce lifecycle; store absolute paths |
| `StorageDriver` | Port for object I/O; resolve URIs/absolute paths at runtime | Contain START_NEW/RESUME/Save rules |
| `InlineDatabaseDriver` | Current-world compatibility | Perform migrations; write content FS |
| `FilesystemDriver` | Map relative keys to FS via adapter | Call `wp_*` directly |
| `WordPressFilesystemAdapter` | WP upload root + safe FS ops | Be used outside FilesystemDriver; write absolutes to DB |
| `PathLayout` | Deterministic ID → relative key | I/O |
| `StorageIndexRepository` (future) | CRUD for index rows | Store blobs or absolute paths |
| `StorageGarbageCollector` (future) | Audit → report → mark; delete only after approval | Auto-delete |
| `StorageDriverFactory` (future) | Config → `StorageDriver` | Be called from Renderer/SDK |
| `StorageLock` (future) | Concurrent edit reservation | Implemented in Phase 1–3 |

---

## 16. Definitive directory layout (FilesystemDriver default encoding)

This tree is the **default physical encoding** of the domain concepts in §9a for `FilesystemDriver`. Other drivers map the same concepts to relative keys without requiring these exact folder names to exist as a portable contract beyond PathLayout.

IDs only — never customer display names. Relative keys start at `tenants/…` under the driver root `eko-print-studio/`.

```text
eko-print-studio/                                    ← driver root (under uploads/ when FS)
└── tenants/                                         ← encodes Tenant
    └── tenant_000001/
        └── customers/                               ← encodes Customer
            └── customer_a3f91c02/                   ← OWNER ROOT (immutable id)
                ├── templates/                       ← encodes Template collection
                │   └── tpl_f82ab913/                ← immutable template id
                │       ├── manifest.json
                │       ├── design.json
                │       ├── preview.png
                │       ├── assets/                  ← user uploads
                │       ├── generated/               ← system output
                │       └── exports/                 ← production
                └── customizations/                  ← encodes Customization collection
                    └── cust_9c8e18d1/                ← immutable customization id
                        ├── manifest.json
                        ├── design.json
                        ├── preview.png
                        ├── assets/
                        ├── generated/
                        └── exports/
```

Rules:

1. **Tenant** partition always present in the domain model (and in this default encoding).  
2. **Customer** is the ownership root.  
3. **Template** and **Customization** collections are siblings — never mixed.  
4. **`assets/` / `generated/` / `exports/`** each have a single responsibility (§11).  
5. Cascade delete follows ownership (§7).  
6. Builtin/code templates (current catalog) are **not** required on disk until a “user templates” product phase; layout is reserved.  
7. On-disk absolute prefix is known only to the driver/adapter.  
8. Entity ids and `object_key` are immutable after creation (§9); display-name changes never rewrite paths.

---

## 17. Future Locking (reserved — not implemented)

Reserve architectural space for **concurrent edit protection** without implementing it now.

### Intent

Prevent two editors from silently overwriting the same customization (or template) object tree.

### Reserved concepts (non-normative until a locking ADR)

| Concept | Role |
|---------|------|
| `StorageLock` | Lease on `object_key` (or entity id) with owner token + expiry |
| `acquireLock` / `renewLock` / `releaseLock` | Future manager or sidecar API |
| Index fields (optional later) | `lock_owner`, `lock_token`, `lock_expires_at` |
| Conflict policy | Fail write if lock held by another session |

### Rules for now

- **Do not** implement locks in Phases 1–3.  
- **Do not** block Save/Resume on missing locks (commerce rules unchanged).  
- Driver interface may later gain optional lock hooks; until then, locking is out of band.  
- Any real locking behavior requires an **addendum ADR** (and must not break ADR-0004/0005).

---

## 18. Migration strategy (planned — not executed now)

| Phase | Name | Deliverable | Runtime effect |
|-------|------|-------------|----------------|
| **1** | Architecture | ADR Accepted + docs alignment | **None** |
| **2** | Drivers | Manager, drivers, PathLayout, WP adapter, fitness ban on scattered FS I/O | **None** (unwired) |
| **3** | Feature flag | Setting; factory; default `inline-db` | **None** unless flag set (still no wire) |
| **4** | Optional migration | Dual-read; opt-in write-new-to-FS; GC audit/report | Opt-in only |
| **5** | Legacy removal | Index-only meta; retire large blobs | Separate acceptance |

**Phase 1 (after Accepted)** = scaffolding/docs only — **no** persistence wiring, **no** migration.

---

## 19. Rollback strategy

| Situation | Action |
|-----------|--------|
| Flag off / driver = inline-db | Behavior ≡ today |
| FS driver enabled but read fails | Dual-read falls back to meta blob (Phase 4 rule) |
| Bad migration batch | Stop job; meta remains source of truth; cleanup via StorageManager only after approval |
| Full revert of Phase 2 code | Remove unused storage package; no commerce call sites yet → safe |

Rollback must **never** require rewriting cart/order history in Phase 1–3.

---

## 20. Compatibility with current installs

- Existing sites keep CPT `eko_ps_session`, `_eko_session_record`, `_eko_session_document`, cart `eko_personalization`, order `_eko_preview`.  
- ADR-0002 remains mandatory for any JSON still written to WP meta.  
- No automatic creation of `uploads/eko-print-studio/` until FilesystemDriver is used.  
- REST and SDK contracts unchanged.  
- Cart/Order remain **reference-only** relative to Storage ownership.  
- `ProductionPreviewRef.data` may remain data URL until a later contract-compatible extension is ADRed.

---

## 21. Risks

| Risk | Mitigation |
|------|------------|
| Premature wiring into SessionRepository | Phases 1–3 forbid call sites; fitness/PR review |
| Scattered FS I/O | Fitness: ban `mkdir`/`unlink`/… outside driver/adapter |
| Absolute paths in DB | Normative §8; index field = relative `object_key` only |
| Path rewritten on rename/display change | §9 immutability; business uses IDs only |
| Ad-hoc folder moves | §9: only Manager → Driver → index |
| Confusing TS `StorageProvider` with object storage | Distinct names: `StorageManager` / `StorageDriver` |
| GC auto-delete destroying live work | §14: Audit → Report → Manual approval → Delete |
| Path traversal | PathLayout sanitizes IDs; adapter resolves under root only |
| Dual-write inconsistency | Phase 4: single writer + verification |
| Guest / anonymous customers | Opaque `customer_*` still required; product maps guest → id later |
| Concurrent edits | §17 reserved; no silent lock in commerce until dedicated ADR |

---

## 22. Implementation plan (phases)

### Phase 1 — Architecture scaffolding (explicit follow-up; not this ADR commit)

- Prefer **no** runtime stubs if they risk autoload coupling — otherwise inert types only.  
- **No** SessionRepository / Cart / Order / REST changes.  
- Gate: `npm run architecture:verify` = 100%.  
- Start only when Product explicitly requests Phase 1 implementation.

### Phase 2 — Drivers

- Implement manager, interface, Inline + Filesystem drivers, PathLayout, WordPress adapter.  
- Enforce relative keys + ownership layout + `assets`/`generated`/`exports`.  
- Unit tests with fake adapter.  
- Still **not** called from persistence.

### Phase 3 — Feature flag

- Settings key; factory; default `inline-db`.  
- Experimental; no production migration.

### Phase 4 — Optional migration

- Dual-read helpers; opt-in FS writes; GC **audit + report** (no auto-delete).  
- Manifest writers optional behind the same flag.

### Phase 5 — Legacy removal

- Separate acceptance; metrics; major if contracts change.

---

## 23. Guarantees for approvers

| Guarantee | How upheld |
|-----------|------------|
| No business rule change | Non-goals + ADR-0004/0005 untouched |
| Runtime = current behavior | No call sites until Phase 4 opt-in; default driver inline |
| Storage v2 decoupled | Own namespace; manager ≠ commerce; WP only in adapter |
| Customer owns files | §7; cart/order/Woo reference only |
| Relative keys only | §8 |
| Opaque + immutable IDs / object_key | §9 |
| Domain ≠ physical folder coupling | §9a |
| Manifest planned | §10 (not implemented now) |
| Clear artifact folders | §11 |
| GC never auto-deletes | §14 |
| Locking reserved only | §17 |
| Moves only via Manager → Driver → index | §9 |
| This ADR is architectural only | Acceptance ≠ automatic Phase 1 code |

---

## 24. Consequences

### Positive

- Ownership and path rules fixed before code — avoids costly retrofits.  
- Portable across hosts and cloud drivers (relative keys).  
- Clear backup/cleanup boundaries per customer.  
- Safe GC and future locking hooks without touching commerce now.

### Negative / cost

- More specification before user-visible benefit.  
- Dual-read complexity in Phase 4.  
- Builtin templates remain code/static until a templates-on-disk product decision.

### Follow-ups (not automatic)

- Product mapping: WP user / guest → opaque `customer_*`.  
- Preview/document as object URL in cart/order (may need contract ADR).  
- GC deletion **policy** after manual approval UX.  
- Locking addendum ADR when concurrent edit is in scope.  
- Index physical store (custom table vs post meta fields).

---

## 25. Completeness checklist (Accepted)

| Topic | Section | Present |
|-------|---------|---------|
| Motivation | §1 | Yes |
| Problem (current state) | §2 | Yes |
| Objectives | §3 | Yes |
| Non-goals | top | Yes |
| Ownership Model | §7 | Yes |
| StorageDriver architecture | §6, §12, §13 | Yes |
| StorageManager responsibility | §13, §15 | Yes |
| Multi-tenant model | §7, §9a, §16 | Yes |
| Object identity | §9 | Yes |
| Object key immutability | §9 | Yes |
| Relative object keys | §8 | Yes |
| Domain concepts vs physical names | §9a | Yes |
| Manifest strategy | §10 | Yes |
| assets / generated / exports | §11 | Yes |
| Garbage Collector lifecycle | §14 | Yes |
| Future locking | §17 | Yes |
| Migration phases | §18, §22 | Yes |
| Rollback strategy | §19 | Yes |
| Compatibility guarantees | §20, §23 | Yes |

**Phase 1 + 1.1** introduced the StorageManager façade, InlineDatabaseDriver, and the Storage Boundary Rule (fitness-enforced). Accepting the ADR did not migrate data; Phase 1 wiring keeps the same WP meta medium.

---

## 26. Storage Boundary Rule (Phase 1.1)

**Rule:** All future access to **object storage** (session record JSON, session document JSON, document transients, and later disk/cloud artifacts) **must** go through `StorageManager`.

```text
Service / domain
      ↓
StorageManager          ← only entry port
      ↓
StorageDriver
      ↓
InlineDatabaseDriver    ← Phase 1 medium (WP meta / transient)
      ↓
JsonMetaPersistence / WP APIs
```

### In scope (must use StorageManager)

| Artifact | Key / meta |
|----------|------------|
| Session record JSON | `_eko_session_record` |
| Session document JSON | `_eko_session_document` |
| Document secondary store | transient `eko_ps_doc_*` |

### Explicit exceptions (not object storage — remain direct WP APIs)

| Area | Why |
|------|-----|
| Session identity / lifecycle / product scalar metas | CPT index fields, not object blobs |
| Product `_eko_template_id` / `_eko_template_mode` | Catalog binding, not Storage objects |
| `OrderPersistence` + `JsonMetaPersistence::encode_for_metadata` | Woo order-item meta API; Phase 4 candidate |
| `SessionToken` transients | Auth tokens, not customization artifacts |
| `JsonMetaPersistence` itself | Low-level slash-safe helper used by drivers |

### Prohibitions

- Domain code calling `JsonMetaPersistence::persist_*`
- Domain `get/update/delete_post_meta` on `_eko_session_record` / `_eko_session_document`
- Domain `set/get/delete_transient` on `eko_ps_doc_*`
- `new JsonMetaPersistence()`
- `StorageManager` calling WP persistence APIs directly

Enforced by **FITNESS-13** (+ INV/ADR-0006 architecture tests).

---

## 27. Storage contracts (Phase 1.2)

Phase 1.2 hardens **internal contracts** so a future `FilesystemDriver` can replace the medium without changing domain services.

### Types (PHP under `storage/`)

| Contract | Role |
|----------|------|
| `StorageObject` | id, type, objectKey, metadata, createdAt, updatedAt (+ optional payload) |
| `StorageObjectType` | template \| customization \| document \| preview \| asset \| export |
| `StorageResult` / `StorageResultStatus` | success \| not_found \| conflict \| failure |
| `StorageException` (+ NotFound, AccessDenied, Conflict, Write) | Driver-agnostic errors |
| `StorageLifecycle` | Documented create/read/update/delete/exists semantics |
| `StorageObjectKey` | Relative + immutable key rules |

### Manager API

- **Legacy** (SessionRepository): `create` / `read` / `update` / `delete` / `exists` / `resolve` — unchanged signatures.  
- **Contract** (new code / Phase 2): `try_read` / `try_create` / `try_update` / `try_delete` → `StorageResult`.

### Object versioning (documented — not migrated)

Future on-disk entities carry `manifest.json` with `schema` / `eko.storage.manifest/1`, artifact references, and revision metadata (see §10). Inline Phase 1 blobs are **not** rewritten to manifests in 1.2.

### Future write consistency (FilesystemDriver requirement)

Drivers that maintain an index + bytes must treat a write as:

```text
write object bytes
  + update index (object_key, status, timestamps)
  + rollback bytes and/or index on partial failure
```

Not implemented in Phase 1.x — required design constraint for Phase 2.

### Runtime impact of 1.2

**None** for happy-path commerce: same meta/transient medium; SessionRepository still uses legacy manager methods; no data migration.

### Controlled activation (dev validation)

- Feature flag `eko_ps_storage_driver` selects the driver for `StorageManager::instance()` / factory tooling.  
- **SessionRepository is pinned to InlineDatabaseDriver** — commerce Save/Resume never follow the flag until a future migration version.  
- Dev validation of FilesystemDriver uses an isolated manager + `LocalFilesystemAdapter` / PathLayout (see `tests/storage/FilesystemDriver.activation.test.ts` + `.fs-dev-activation-report.json`).  
- Rollback for tooling: return `inline` from the filter. Commerce rollback is a no-op (data never left meta).

---

## 28. FilesystemDriver production readiness (Phase 2.1)

### Still true

- Default driver = **inline** (no user-visible change).  
- FilesystemDriver is **opt-in** only (`eko_ps_storage_driver` / factory).  
- No migration, no shadow mode, no SessionRepository wire-up in this release.

### Hardening delivered

| Area | Capability |
|------|------------|
| Integrity | `StorageIntegrity` (sha256, size); sidecar embeds integrity; `verify_integrity()` |
| Manifest | May carry `objectKey`, `size`, `checksum`, `schemaVersion`, timestamps |
| Health | `StorageManager::health_check()` / `FilesystemDriver::health_check()` (probe only) |
| Write TX | temp → validate → commit → index → cleanup; create rollback on failure |
| Resolve | `eko-fs://{object_key}` — no absolute OS paths to business |
| Errors | Contextual `operation` / `objectKey` / `adapter`; sanitized messages |

### Checklist before production activation (future product version only)

1. `health_check()` ok on target host (root writable).  
2. Feature flag / filter explicitly set to `filesystem` on a **staging** site first.  
3. Dual-read / migration plan approved via a **new product version** — not “flip and pray”.  
4. Backup of `uploads/eko-print-studio` and DB.  
5. Confirm SessionRepository still on inline until dual-read exists.  
6. Monitor `StorageException::to_safe_array()` diagnostics — no path leaks.

### Current limitations

- Update rollback does not restore previous bytes (dual-buffer deferred).  
- No distributed transactions / GC auto-delete.  
- Order/cart blobs still outside FilesystemDriver.  
- Activation without dual-read would desync commerce — **forbidden** until a future migration version.

---

## 29. Project closure — Storage v2 Completed

**Date:** 2026-07-30

Storage v2 is **architecturally complete and frozen**. Product development focus returns to the Eko Print Studio editor and commerce UX.

O Storage v2 encontra-se arquiteturalmente concluído e congelado. Novas alterações somente deverão ocorrer mediante necessidade real de produto ou uma futura versão de migração.

### Delivered (stable infrastructure — do not reopen as active work)

- ADR-0006 · StorageManager · StorageDriver · InlineDatabaseDriver · FilesystemDriver  
- Contracts · Boundary (FITNESS-13) · Health check · Integrity · Manifest · PathLayout · Tests  

### Explicitly deferred (possibilities only — not current backlog)

Dual-read / dual-write · Migration · Shadow mode · GC · Cloud / S3 / Azure / MinIO · New drivers  

### Checkpoint

See [docs/checkpoints/2026-07-30-storage-v2-completed.md](../checkpoints/2026-07-30-storage-v2-completed.md).

---

## Changelog

| Date | Change |
|------|--------|
| 2026-07-29 | Proposed — Driver model, multi-tenant layout, GC design, phased migration |
| 2026-07-29 | Final review — Ownership Model; relative `object_key`; opaque IDs; manifest; assets/generated/exports; GC manual approval flow; Future Locking reserved |
| 2026-07-29 | **Accepted** — Object Identity and Immutability; no ad-hoc moves; domain vs physical naming; completeness checklist |
| 2026-07-29 | Phase 1 implemented — StorageManager + StorageDriver + InlineDatabaseDriver; SessionRepository blobs via manager; default `inline` |
| 2026-07-29 | Phase 1.1 — Storage Boundary Rule; FITNESS-13 |
| 2026-07-29 | Phase 1.2 — StorageObject / StorageResult / exceptions / lifecycle / object_key contracts |
| 2026-07-29 | Phase 2 — FilesystemDriver + adapters + PathLayout + manifest |
| 2026-07-29 | Phase 2.1 — Integrity; health_check; write TX; safe errors |
| 2026-07-30 | Controlled FS activation validation — commerce pinned to inline |
| 2026-07-30 | **Completed (frozen)** — Storage v2 project closed; runtime Inline; FilesystemDriver dormant; no migration this release |
