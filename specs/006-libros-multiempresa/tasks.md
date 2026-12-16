# Tasks 006 — Libros de gestión de comunidades y condominios

| Campo | Valor |
|-------|-------|
| Spec | [spec.md](spec.md) · Plan: [plan.md](plan.md) (aprobado el 2026-11-25) |
| Fecha | 2026-11-25 |

## 006a · Núcleo: naturaleza, tipos admitidos, inicio, apertura y contraparte
- [x] **T001** Contrato en rojo `[R-CORE-019]`: el plan guarda `nature` y `entityKinds` (por defecto OFFICIAL y
  PLATFORM); una entidad de un tipo no admitido → `ENTITY_KIND_NOT_ALLOWED`; `entityKinds` vacío o desconocido →
  `CHART_INVALID`.
- [x] **T002** Contrato en rojo `[R-CORE-020]`: antes de `booksFrom` → `BEFORE_BOOKS_START`; `open` crea la apertura
  en `booksFrom`, con `approvalRef` y `actor`; repetirla con la misma referencia es idempotente y con otra →
  `OPENING_INVALID`; `post` de `OpeningBalance` → `OPENING_INVALID`; sin `booksFrom` → `OPENING_INVALID`.
- [x] **T003** Contrato en rojo: `party` se guarda y se relee en el asiento; mal formada → `INVALID_INPUT`.
- [x] **T004** Migración **0009** (completa: chart, entity, journal_entry, grupos y presupuesto) y prueba PG de sus
  guardias.
- [x] **T005** Implementación en tipos, motor, almacén en memoria y PostgreSQL.
- [x] **T006** Catálogo de eventos genérico (`EventDefinition<R>`, `FrameworkData.events`, `nature`, `entityKinds`)
  sin cambiar los marcos MIJEX (`tests/frameworks/mijex.test.ts` en verde).

## 006b · Marcos de gestión
- [x] **T010** `COMMUNITY_EVENTS` y los marcos ES-LPH-GESTION y DO-CONDOMINIO-GESTION (plan §3.3), con prueba de
  cuentas, roles, eventos cuadrados y `MANAGEMENT`/`COMMUNITY`.

## 006c · Presupuestos e informes
- [x] **T020** `[R-CORE-021]` presupuesto versionado (memoria y PG).
- [x] **T021** `[R-ES-301]` `budgetReport` (devengo frente a presupuesto) y `cashReport` (caja).
- [x] **T022** `partyBalances` (morosidad por contraparte).
- [x] **T023** `[R-ES-302]` `reserveFundStatus` (ES 10 %; RD `NOT_APPLICABLE`).

## Cierre
- [x] **T090** Verificación: lint, typecheck, test, test:pg, build y knip; regresión de HS y Property (typecheck).
- [x] **T091** Documentación: reglas R-CORE-019 a R-CORE-021, R-ES-301 y R-ES-302; diseño técnico; changeset MINOR.
- [x] **T092** 0009 aplicada en desarrollo el 2026-11-25, aprobada por el dueño (REF-DEC-018):
  - aplicada con `migrate()` de la librería en `mijex_contingencia_dev` y `mijex_property`, con la huella idéntica a la
    del fichero;
  - planes existentes: `OFFICIAL`/`PLATFORM`, sin datos nuevos;
  - copias validadas con `pg_restore -l` en `~/mijex-backups/*-pre006-20261125-194932.dump`;
  - no se tocó la base compartida `mijex` ni staging o producción.

## Notas de implementación (2026-11-25)
- Desviación menor del plan §3.2: `books_from` solo se fija al dar de alta la entidad. La entidad sigue siendo inmutable
  (sin guardia de actualización), lo que es más simple y seguro. Para una entidad ya creada sin fecha de inicio hay que
  dar de alta otra.
- Corregir la apertura no entra en este corte: el índice único admite una sola apertura vigente y se corrige con
  asientos posteriores. Para reabrir hay que revertir la apertura y la spec que lo necesite tendrá que contemplarlo.
- Para el dueño: en R-ES-302, la base del mínimo son los **gastos** del último presupuesto ordinario (nivel B) y el
  mínimo se redondea al céntimo superior (el menor importe que cumple el 10 % exacto). Es un redondeo de dinero:
  confirmar.

## Resultados (2026-11-25)
- Librería: unitarias 114/114, PostgreSQL 68/68, typecheck, `eslint src tests`, build y knip (solo `.agents/`).
- Property: typecheck y unitarias 557/557. HS: typecheck y suite completa, 236 ficheros y 1331 pruebas en verde (6 omitidas).

## 006e · Libros de gestión de la organización (plan §9 aprobado, 2026-12-10)
- [x] **T030** Contratos en rojo `[R-CORE-022]`: con los marcos de organización, los fondos de terceros y las fianzas
  quedan en el pasivo; `OFFICIAL` sigue rechazado para `ORGANIZATION`.
- [x] **T031** `src/frameworks/organization.ts`: marcos ES y RD, eventos y cuentas; exportación en `frameworks/index.ts`.
- [x] **T032** `[R-CORE-023]` `operationToEvent(record)`: tabla `kind` × `nature` → evento; `null` = a revisión.
- [x] **T033** (089 Q5: contraparte = propietario; informe `/org-books/third-party-funds`) Saldo de fondos de terceros por propietario: `partyBalances` ya sirve si el asiento lleva al propietario como `party`. Un asiento tiene una sola contraparte, así que la spec de Property decide si el cargo de terceros lleva al propietario (fondos por propietario) o al inquilino (morosidad); la morosidad del inquilino también sale del registro 003.
- [x] **T034** Verificación: lint, typecheck, test, test:pg, build y knip; changeset MINOR; reglas, referencias y diseño
  técnico.
- [x] **T035** Property: spec 089 implementada en la rama `feat/089-libros-organizacion` (activación, contabilización, revisión, informes y pantalla). Pendiente: publicar contable-core 0.2.0 y fusionar.

## Verificación de CI
- [ ] **T036** Ejecutar en GitHub la CI con PostgreSQL 17 efímero, migración desde vacío, pruebas de integración y
  actualización de `0008` a `0009` con datos; comprobar también lint, typecheck, unitarias, build y knip.
