# ADR-0005 — Official START_NEW vs RESUME decision (immutable)

**Status:** Accepted  
**Date:** 2026-07-17  
**Deciders:** Architecture / Product  
**Related:** [INV-14](./invariants.md) · [HR-20](./HISTORICAL_REGRESSIONS.md) · [ADR-0004](./ADR-0004-official-commerce-flow.md) · [CONTRACTS](./CONTRACTS.md)

## Context

Storefront regressions repeatedly reintroduced “resume by product” heuristics (last session, active cart line, sessionStorage, PDP button attrs). That caused Maria/João overwrite and wrong cart/order reopens.

The commerce flow (ADR-0004) is stable. What was missing was a single, immutable rule for **when** to mint vs resume a Customization.

## Decision

There is **exactly one** official decision table:

| Origin | Control | Operation |
|--------|---------|-----------|
| PDP — “Personalizar” | `[data-eko-personalize]` | **START_NEW** — always new `customizationId`; never resume |
| Cart — “Editar Personalização” | `[data-eko-edit-customization]` + line `customizationId` | **RESUME(customizationId)** — that line only |
| Order — “Editar Personalização” | `[data-eko-edit-customization]` + item `customizationId` | **RESUME(customizationId)** — that item only |

### Source of truth for open identity

`customizationId` only.

**Must not decide open target:** `productId`, `templateId`, last session, active session, cache, `sessionStorage`, React state, browser heuristics.

Those may exist as **UX cache only**.

### Prohibitions

- Resume by `productId` / `templateId` / last personalization / active session  
- Automatic resume on PDP open  
- Fallback to “latest customization for product” when opening from PDP  
- Any component inventing its own START/RESUME rule  

### Pipeline

```text
PDP → START_NEW → Save → Finalize → Cart → Order → Edit → RESUME(customizationId)
```

A Customization attached to a cart line belongs **exclusively** to that line. Returning to the PDP and clicking Personalizar **must** mint a new Customization.

### Identity across the cycle

Once minted, `customizationId` is permanent through Save → Resume → Finalize → Cart → Checkout → Order → Reopen. No step may replace it for that entity.

## Consequences

- Enforcement owners: `host-bridge.js` (PDP/cart), `admin-reopen.js` (order), cart/order button markup.  
- `product_context` / `for_product` may still return product-scoped data for **status/UX/token**, but must **never** be used as the START/RESUME decision when the entrypoint is PDP.  
- Changing this table requires a **replacement ADR** — not a “quick UX fix”.  
- Shielded by **INV-14** + **HR-20** + architecture tests.

## Non-goals

Does not change SessionRepository, JsonMetaPersistence, Save/Resume/Finalize SDK internals, REST payload schemas, or lifecycle state machine edges.
