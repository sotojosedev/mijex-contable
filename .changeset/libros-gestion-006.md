---
"@sotojosedev/contable-core": minor
---

Spec 006: libros **de gestión** (no oficiales) para comunidades (ES, `ES-LPH-GESTION`) y condominios (RD,
`DO-CONDOMINIO-GESTION`). Todo es aditivo:
- `Chart.nature` y `Chart.entityKinds` (R-CORE-019), con `ENTITY_KIND_NOT_ALLOWED`.
- `RegisterEntityInput.booksFrom` y `ledger.open` para la apertura única aprobada (R-CORE-020), con
  `BEFORE_BOOKS_START` y `OPENING_INVALID`.
- `BusinessEvent.party` / `JournalEntry.party` y `ledger.partyBalances`.
- `ledger.registerBudget` / `ledger.budget` (R-CORE-021, `BUDGET_INVALID`) y `ledger.entity`.
- Informes `budgetReport`, `cashReport` y `reserveFundStatus`.
- Catálogos de eventos por marco (`FrameworkData.events`, `eventRuleIds`, `reserveFundMinimum`).
- Migración 0009.

Un marco existente solo admite entidades `PLATFORM`: registrar otro tipo en él falla.

Property 081: eventos `OpeningReceivable` (pendiente de la apertura por deudor, solo en `booksFrom` y con contraparte) y
`OwnerAdvanceRefunded` (devolución de un saldo a favor).
