# ADR-0007 — Permissions & Interaction Rules Foundation Contracts

**Status:** Accepted  
**Date:** 2026-08-28  
**Deciders:** Architecture / P0 Rebuild  
**Related:** [EDITABLE_REGIONS.md](./EDITABLE_REGIONS.md) · [INTERACTION_RULES.md](./INTERACTION_RULES.md) · [AUTHOR_EDITING_ESSENTIALS.md](./AUTHOR_EDITING_ESSENTIALS.md)

## Context

EPIC-ISOLATION.2 reconstructed the Permissions & Interaction Rules foundation on the frozen P0 baseline (`0865f01`). An adversarial audit (EPIC-ISOLATION.3/4) found two semantic divergences:

1. `isAuthorMasterEditing` incorrectly used `metadata.productId` as a discriminator — a test-fixture workaround, not domain contract.
2. `TemplateRulesEngine` preserved a pre-07C P0 exemption allowing `select` on `element.locked` elements, conflicting with consolidated interaction rules on the main line.

P0-B/P0-A test fixtures (`editableDoc`) used `type: 'template'` + `lockMaster: false`, which correctly signals Author Master editing and falsely triggered author bypass in composition/selection tests.

## Decision 1 — Author Master identity

Author Master editing is identified **only** by document state:

```text
document.type === 'template'
AND permissions.lockMaster === false
```

`metadata.productId` is **not** part of Author identity. It is optional catalog/commerce metadata. All production master creation paths may set it, but permission evaluation must not read it.

Unlock transition: `unlockMasterForAuthor` / `loadMasterDocumentForAuthor` (Templates lifecycle — deferred integration).

## Decision 2 — Creator/session locked & editable gates

In Creator/session context (`type: 'session'` or any non-author template):

```text
element.locked === true  → deny ALL actions including select
element.editable === false → deny ALL actions including select
```

No `action !== 'select'` exemption for `element.locked`.

Author Master (`template` + `lockMaster: false`) bypasses `editable`, `locked`, and interaction constraints, except explicit guide protection (`metadata.guide === true`).

## Decision 3 — P0 fixture correction

Test fixtures named `editableDoc` that represented Creator-editable documents must use:

```text
type: 'session'
```

with `canEdit: true` (and related session permissions), **not** `type: 'template'` + `lockMaster: false`.

Rationale: unlocked template documents semantically mean Author Master editing per Decision 1. Fixtures must not mimic author state when testing Creator composition or selection behavior.

## Decision 4 — Command authorization boundary

Commands `SetElementCustomerEditable` and `SetElementInteractionConstraints` validate:

```text
document.type === 'template'
```

only at the command layer. They do **not** check `lockMaster`, `isAuthorMasterEditing`, archived master status, or Author UI context.

Contextual authorization belongs to store/session/UI integration (future Author epic):

- `editorStore.setElementCustomerEditable`
- `editorStore.setElementInteractionConstraints`
- `AuthorEditingPanel`

Fail-closed at UI/store; command layer remains a domain mutator with minimal document-type guard.

## Decision 5 — Explicitly deferred (not in this epic)

The following are **out of scope** for Permissions Foundation isolation:

- Author UI / `AuthorModeContext` integration
- Variables commands gated by `isAuthorMasterEditing`
- Visibility epic bypass rules
- Templates lifecycle (`unlockMasterForAuthor`, publish/archive)
- Assets / media upload permissions
- Projected layout
- Equalize / Tidy Up
- TransformHud
- WooCommerce adapters
- Smart Guides / Precision distribution UI

This epic delivers primitives (`elementPermissions`, `interactionConstraints`, `TemplateRulesEngine` deltas, command types/handlers, tests) only.

## Consequences

- P0 `TemplateRulesEngine` brand-select test updated to deny select on locked/protected brand elements in Creator session (aligns with INTERACTION_RULES.md).
- Composition and selection P0 fixtures use `session` type — no false author bypass.
- Future merge with main dirty tree: `isAuthorMasterEditing` and `TemplateRulesEngine.can` match main semantics for these contracts.
- Store/session wiring for permission commands remains a separate integration step.

## Non-goals

Does not add `AuthorModeContext`, new permission stores, `productId` heuristics, or command-layer `lockMaster` guards. Does not implement any deferred epic listed in Decision 5.
