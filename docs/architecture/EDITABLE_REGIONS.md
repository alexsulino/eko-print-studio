# Editable Regions (Epic 07B)

Integration layer for **customer edit permissions** on Template Master elements.

> **Naming:** Editable Regions means **element-level customer permissions** (`element.editable`).
> It is **not** `DocumentRegion`, bleed/safe/margin geometry, or `createRegion()`.

## Source of truth

| Field | Meaning |
|-------|---------|
| **`element.editable`** | Customer permission — `true` = Editable, `false` = Locked for Creator |
| **`element.constraints.*`** | Synced interaction flags when toggling Editable / Locked (Permissions Foundation) |
| **`element.locked`** | Layer / hierarchy lock (separate) — **not** the Author Editable/Locked toggle |

There is **no** parallel permission store. Permissions live on each `EkoElement` inside the persisted `EkoDocument`.

## Author × Creator

| Context | Behavior |
|---------|----------|
| **Author Master** (`type: template`, `permissions.lockMaster === false`) | Author can edit **all** elements, including customer-Locked ones |
| **Creator / session** (`type: session`) | Respects `editable` + `locked` — locked elements cannot be selected or mutated |

Author identity uses **only** document state. `metadata.productId` is **not** part of Author detection.

## Permissions Foundation (ADR-0007)

Domain primitives were delivered in commit `3878d0c`:

- `src/core/permissions/elementPermissions.ts`
- `src/core/permissions/interactionConstraints.ts`
- `SetElementCustomerEditable` / `SetElementInteractionConstraints` commands
- `TemplateRulesEngine` author / editable / locked / constraint gates
- `tests/templates/TemplateInteractionRules.test.ts`

See [ADR-0007 — Permissions & Interaction Rules Foundation](./ADR-0007-permissions-interaction-rules-foundation.md).

## This epic — integration delivered

| Layer | Responsibility |
|-------|----------------|
| **Store** | `setElementCustomerEditable`, `setElementInteractionConstraints` — template guard, archived-master guard, dispatch to commands |
| **EditorSession** | Thin facades delegating to the store |
| **protectedElement** | Creator vs Author Master protection via `isCustomerInteractionBlocked` |
| **ObjectLayer** | Passes document into `isProtectedElement` for cursor affordance |

## Deferred (not in this epic)

| Item | Epic |
|------|------|
| Layer badges (✏ / 🔒) | Layers UI (overlaps Layers DnD) |
| `AuthorEditingPanel` | Author UI |
| Templates publish / archive / duplicate lifecycle | Templates |
| `DocumentRegion`, `createRegion`, `updateDocumentGeometry` | Document Geometry |
| Variables, Visibility, Assets, Projected, Equalize, Tidy | Respective epics |

## Persistence

Permissions survive normal document serialization and `cloneToSession()` via element fields on `EkoDocument`. Full Templates lifecycle persistence (draft / publish / archive) is deferred.

## Related

- [INTERACTION_RULES.md](./INTERACTION_RULES.md)
- [ADR-0007 — Permissions & Interaction Rules Foundation](./ADR-0007-permissions-interaction-rules-foundation.md)
- `src/core/permissions/elementPermissions.ts`
- `src/core/rules/TemplateRulesEngine.ts`
- `tests/templates/EditableRegions.test.ts` — store / session / protectedElement integration
