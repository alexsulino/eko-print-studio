# Checkpoint — 2026-07-17 — Cart Edit → PDP redirect

**Status:** Pausa de desenvolvimento — retomada a partir deste ponto  
**Validação:** `npm run architecture:verify` → **100%**  
**Escopo desta etapa:** Ajuste fino de navegação no fluxo WooCommerce “Editar Personalização” (carrinho). Sem mudanças em Save / Resume / Finalize / SDK / persistência.

---

## Estado concluído

### Fluxo anterior

```text
Carrinho → Editar Personalização → abrir editor/modal diretamente no carrinho
```

### Fluxo atual

```text
Carrinho
  → clique "Editar Personalização"
  → redirect para página do produto (PDP)
  → URL recebe: ?eko_customization_id={id}
  → PDP carrega
  → host-bridge.js identifica resume request
  → openEditorForProduct(productId, customizationId)
  → reutiliza fluxo existente de RESUME
  → remove query com history.replaceState()
```

---

## Arquivos alterados nesta etapa

### 1. `integrations/woocommerce/eko-print-studio/services/CartPersistence.php`

- Botão de edição passa a incluir a URL do produto de origem (`data-product-url`).
- Continua expondo `data-eko-edit-customization`, `data-customization-id`, `data-session-id`, `data-product-id`.

### 2. `integrations/woocommerce/eko-print-studio/assets/js/host-bridge.js`

- Fora da PDP: redirect para o produto de origem com `eko_customization_id`.
- Na PDP: `maybeAutoOpenResumeFromUrl()` detecta o query param e chama `openEditorForProduct(productId, customizationId)`.
- Query removida após inicialização (`history.replaceState`).

*(Nesta sessão também existiam alterações operacionais anteriores — versionamento de assets por `filemtime`, etc. — fora do escopo deste fluxo de navegação; não reabrir sem necessidade.)*

---

## Garantias mantidas

| Área | Estado |
|------|--------|
| START_NEW (PDP “Personalizar”) | Intacta |
| RESUME (`openEditorForProduct` com hint) | Reutilizado |
| Admin pedido (`admin-reopen.js`) | Não alterado nesta etapa de navegação |
| Save / Finalize | Não alterados |
| SDK / EkoDocument / editor / renderer | Não alterados |
| Persistência (SessionRepository, JsonMeta, Composite, Woo provider) | Não alterada |

---

## Decisões arquiteturais (esta etapa)

- Carrinho **não** deve ser host do editor.
- PDP é a origem visual do produto e concentra a experiência de personalização.
- Não criar fluxos paralelos de edição.
- Toda reabertura storefront do carrinho converge para `openEditorForProduct()`.
- `sessionStorage` **não** é fonte primária de estado (handoff = query `eko_customization_id` → RESUME oficial).

Relacionado: [ADR-0005](../architecture/ADR-0005-start-new-vs-resume.md) / INV-14 (PDP = START_NEW; Cart/Order = RESUME(`customizationId`)).

---

## Próxima sessão — checklist obrigatório

Antes de qualquer nova implementação:

1. Revisar o fluxo atual (este documento + código em `host-bridge.js` / `CartPersistence.php`).
2. Executar testes de regressão manuais:
   - criar nova personalização (PDP “Personalizar”);
   - editar personalização pelo carrinho (redirect → PDP → editor);
   - dois produtos iguais com personalizações diferentes (Maria / João).
3. Confirmar que o `customizationId` correto é mantido no resume e no carrinho após salvar.
4. Só então continuar a próxima etapa do roadmap ([`docs/roadmap.md`](../roadmap.md)).

---

## Como retomar

```bash
npm run architecture:verify
```

Deploy do plugin Woo deve incluir os assets atualizados (`host-bridge.js` com versionamento por `filemtime` via `eko_ps_asset_ver`).

**Não** retomar com refatoração ampla de arquitetura sem necessidade explícita — este checkpoint é um ponto de parada estável.
