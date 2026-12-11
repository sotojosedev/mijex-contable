# Plan 006 — Libros de gestión de comunidades y condominios

| Campo | Valor |
|-------|-------|
| Estado | Aprobado por el dueño el 2026-11-25 (P1–P4) |
| Spec | [spec.md](spec.md) · Clarify: [clarify.md](clarify.md) (resuelto, REF-DEC-017) |
| Fecha | 2026-11-25 |

> Fase 3 del proceso SDD. Hay tres stop conditions que decide el dueño: el **plan de cuentas** de los marcos de gestión
> (§3.3), la **migración 0009** (§3.2) y el **diseño de la API** (§3.1, solo aditivo).

## 1. Resumen técnico
- Las comunidades (ES) y los condominios (RD) son entidades `COMMUNITY` con **libros de gestión**: se reutilizan el
  motor, los asientos por evento y rol, las vigencias, la inmutabilidad y la idempotencia de la 001.
- Novedades:
  - una **naturaleza** del marco (`OFFICIAL` | `MANAGEMENT`) y los **tipos de entidad** que admite;
  - una **fecha de inicio** de los libros y un asiento de **apertura** aprobado;
  - una **contraparte** por asiento (el propietario, para la morosidad);
  - **presupuestos** versionados;
  - tres informes: devengo frente a presupuesto, caja y fondo de reserva.
- Las organizaciones siguen con el registro de la 003 y su CSV. El núcleo rechaza libros para `ORGANIZATION` y `OWNER`
  mientras ningún marco los admita: la contabilidad oficial futura será otro marco, sin tocar el núcleo (condición 9).
- No hay cálculo fiscal: una retención que practique la comunidad llega como importe dado por la aplicación (desde
  fiscal-core) y solo se registra (AGENTS.md §7, condición 8).

## 2. Inventario (reutilizar antes de escribir)
| Tipo | Elemento existente | Uso en este plan |
|------|-------------------|------------------|
| Núcleo | `core/ledger.ts` (`registerEntity`, `post`, `reverse`, `trialBalance`, `incomeStatement`, `balanceSheet`) | ampliar: tipo de entidad admitido, fecha de inicio, contraparte |
| Núcleo | `core/types.ts` (`LedgerEntity`, `Chart`, `Account.group`, `BusinessEvent`, `JournalEntry`) | campos opcionales nuevos (compatibles) |
| Marcos | `frameworks/events.ts` (`Role`, `EventDefinition`, `MIJEX_EVENTS`) y `frameworks/mijex.ts` (`FrameworkData`, `installFramework`, `ensureFramework`) | generalizar a catálogos por marco; MIJEX no cambia |
| Registro 003 | `operations/` (`OperationInput`, `source`, `links`) | origen de los eventos de la comunidad: el asiento enlaza el registro (sin duplicarlo, condición 1) |
| Conciliación 002 | `reconciliation/` | movimientos bancarios de la comunidad, sin cambios |
| Dinero | `formatMinor` / `parseMinor` de fiscal-core | reutilizar |
| Esquema PG | `migrations/0001`–`0008` | migración nueva **0009** (aditiva) |
| Tests | `tests/core`, `tests/frameworks`, `tests/pg` | ampliar con contrato memoria y PG |
| Consumidores | Property (comunidades, condominios); HS sin cambios | la integración de Property es una spec suya (006d) |

## 3. Diseño
### 3.1 API pública (solo aditiva, versión MINOR)
- `Chart.nature?: "OFFICIAL" | "MANAGEMENT"` (por defecto `OFFICIAL`) y `Chart.entityKinds?: readonly EntityKind[]`
  (por defecto `["PLATFORM"]`). `FrameworkData` lleva los dos campos y, opcionalmente, su propio catálogo de eventos
  (`events`, por defecto `MIJEX_EVENTS`). `Role` pasa a `string` en el catálogo genérico, con `MijexRole` como alias del
  actual para no romper tipos.
- `RegisterEntityInput.booksFrom?: CivilDate`. Un asiento anterior a esa fecha → `LedgerError("BEFORE_BOOKS_START")`.
- `registerEntity` y `post` comprueban que el plan vigente del marco admite el tipo de entidad; si no, lanzan
  `LedgerError("ENTITY_KIND_NOT_ALLOWED")` (CA5).
- `BusinessEvent.party?: { readonly system: string; readonly ref: string }`, que se guarda en `JournalEntry.party` y no
  contiene datos personales, solo una referencia.
- Apertura: evento `OpeningBalance` con `source = { system: "approval", id: <acta o documento> }`. Solo uno por
  entidad (idempotencia por `name = "opening"`), fechado en `booksFrom`, cuadrado y con `actor` obligatorio.
- Presupuestos: `ledger.registerBudget({ entityId, fiscalYear, kind: "ORDINARY" | "EXTRAORDINARY", lines: [{ account,
  amount }], approvedOn, approvalRef, recordedBy })`, de solo inserción; una versión nueva sustituye a la anterior del
  mismo año y tipo. Lectura con `ledger.budget(entityId, fiscalYear, kind)`.
- Informes (con `nature` en el resultado; la interfaz debe mostrar «Libros de gestión, no oficiales»):
  - `budgetReport(entityId, { fiscalYear })`: devengo por cuenta frente al presupuesto ordinario, con desviación.
  - `cashReport(entityId, { from, to })`: saldos inicial y final de las cuentas de grupo `CASH` y entradas y salidas
    por tipo de evento. Es un informe **de caja**, rotulado así.
  - `partyBalances(entityId, { at, account })`: pendientes de cobro (o de pago) por contraparte, para la morosidad.
  - `reserveFundStatus(entityId, { at })`: saldo del fondo, mínimo exigido y aviso si no llega. El mínimo es un
    **dato del marco** (`reserveFundMinimum: { basisPoints, ruleId, referenceIds }`): ES 1 000 pb (R-ES-302); RD sin
    dato → `NOT_APPLICABLE`.
- Errores nuevos: `ENTITY_KIND_NOT_ALLOWED`, `BEFORE_BOOKS_START`, `BUDGET_INVALID`, `OPENING_INVALID`.

### 3.2 Datos y migración 0009 (aditiva, `supabase-postgres-best-practices`)
- `contable.chart`:
  - `nature TEXT NOT NULL DEFAULT 'OFFICIAL' CHECK (nature IN ('OFFICIAL','MANAGEMENT'))`;
  - `entity_kinds TEXT[] NOT NULL DEFAULT '{PLATFORM}'`.
  - Los planes existentes quedan como `OFFICIAL` y `{PLATFORM}`, que es lo que son hoy.
- `contable.entity.books_from DATE NULL`: los datos existentes no cambian. Es la única excepción a la inmutabilidad de
  la entidad, y solo se permite de NULL a fecha mientras la entidad no tenga asientos, con una guardia en el trigger.
- `contable.journal_entry`:
  - `party_system TEXT NULL` y `party_ref TEXT NULL`, juntos o ninguno (CHECK);
  - índice parcial `(entity_id, party_system, party_ref) WHERE party_ref IS NOT NULL`.
- `contable.account.statement_group`: el CHECK se amplía a `('COST_OF_SALES','CASH','RESERVE_FUND')`.
- `contable.budget`:
  - columnas: `id`, `entity_id`, `fiscal_year`, `kind`, `version`, `approved_on`, `approval_ref`, `recorded_by` y
    `created_at`;
  - UNIQUE `(entity_id, fiscal_year, kind, version)`.
- `contable.budget_line`: `budget_id`, `account` y `amount BIGINT CHECK (amount >= 0)`.
- Las dos tablas de presupuesto son de solo inserción (`reject_mutation`).
- **Vuelta atrás:** todas las columnas son anulables o tienen valor por defecto, y las tablas son nuevas. Revertir es
  borrarlas con las tablas vacías (comprobado en la migración inversa de la prueba).
- **Aplicación:** primero en la base de pruebas; en desarrollo (`mijex_property` y `mijex_contingencia_dev`) solo con
  copia previa y aprobación. Nada en staging ni en producción.

### 3.3 Marcos de gestión como datos (propuesta para revisar)
Dos marcos `MANAGEMENT` que admiten `COMMUNITY`, con su catálogo de eventos `COMMUNITY_EVENTS`:

| Rol | ES-LPH-GESTION (cód. / nombre) | DO-CONDOMINIO-GESTION | Tipo | Grupo |
|-----|-------------------------------|-----------------------|------|-------|
| BANK | 5720 Bancos (cuenta de la comunidad) | 1101 Bancos (cuenta del condominio) | ASSET | CASH |
| CASH | 5700 Caja | 1102 Caja | ASSET | CASH |
| OWNERS_RECEIVABLE | 4300 Propietarios, cuotas pendientes | 1201 Condóminos, cuotas pendientes | ASSET | — |
| OWNER_ADVANCES | 4380 Anticipos de propietarios | 2102 Anticipos de condóminos | LIABILITY | — |
| SUPPLIERS_PAYABLE | 4000 Proveedores | 2101 Proveedores | LIABILITY | — |
| WITHHOLDING_PAYABLE | 4751 Retenciones practicadas (IRPF) | 2103 Retenciones por pagar | LIABILITY | — |
| RESERVE_FUND | 1130 Fondo de reserva (LPH art. 9.1.f) | 3102 Fondo de reserva | EQUITY | RESERVE_FUND |
| OPENING_EQUITY | 1200 Remanente de la comunidad | 3101 Patrimonio del condominio | EQUITY | — |
| FEES_REVENUE | 7051 Cuotas ordinarias | 4101 Cuotas ordinarias | REVENUE | — |
| LEVY_REVENUE | 7052 Derramas | 4102 Cuotas extraordinarias | REVENUE | — |
| OTHER_REVENUE | 7590 Otros ingresos | 4109 Otros ingresos | REVENUE | — |
| RESERVE_APPLIED | 7950 Aplicación del fondo de reserva | 4110 Aplicación del fondo de reserva | REVENUE | — |
| EXP_MAINTENANCE | 6220 Reparaciones y conservación | 5101 Mantenimiento y reparaciones | EXPENSE | — |
| EXP_UTILITIES | 6280 Suministros | 5102 Servicios (agua, luz) | EXPENSE | — |
| EXP_INSURANCE | 6250 Seguros | 5103 Seguros | EXPENSE | — |
| EXP_ADMINISTRATION | 6230 Administración | 5104 Administración | EXPENSE | — |
| EXP_STAFF | 6400 Personal (portería, limpieza) | 5105 Personal | EXPENSE | — |
| EXP_OTHER | 6290 Otros gastos | 5109 Otros gastos | EXPENSE | — |

- Los códigos españoles siguen la numeración del PGC por familiaridad, aunque la comunidad no está sujeta al PGC. Por
  eso el marco no es oficial: no se cita el PGC como fuente. Fuentes: LPH (REF-ES-014) y REF-DEC-017.
- RD no tiene fuente legal verificada: `referenceIds = ["REF-DEC-017"]` y el marco no declara cumplimiento legal (Q4).
  El régimen jurídico se estudia en la spec 007.
- Eventos (`COMMUNITY_EVENTS`, devengo con pendientes de cobro y pago, Q3):

| Evento | Líneas |
|--------|--------|
| `OpeningBalance` | D BANK, CASH, OWNERS_RECEIVABLE / C SUPPLIERS_PAYABLE, OWNER_ADVANCES, WITHHOLDING_PAYABLE, RESERVE_FUND, OPENING_EQUITY |
| `FeeAccrued` | D OWNERS_RECEIVABLE (`total`) / C FEES_REVENUE (`ordinary`), RESERVE_FUND (`reserve`) |
| `LevyAccrued` | D OWNERS_RECEIVABLE / C LEVY_REVENUE |
| `OwnerPaymentReceived` | D BANK o CASH / C OWNERS_RECEIVABLE (`applied`), OWNER_ADVANCES (`excess`) |
| `OwnerAdvanceApplied` | D OWNER_ADVANCES / C OWNERS_RECEIVABLE |
| `ExpenseAccrued` | D EXP_* (una clave por partida) / C SUPPLIERS_PAYABLE (`net`), WITHHOLDING_PAYABLE (`withheld`) |
| `SupplierPaid` | D SUPPLIERS_PAYABLE / C BANK o CASH |
| `WithholdingPaid` | D WITHHOLDING_PAYABLE / C BANK |
| `ReserveFundApplied` | D RESERVE_FUND / C RESERVE_APPLIED |
| `OtherIncome` | D BANK / C OTHER_REVENUE |

- Reglas: R-CORE-019, R-CORE-020 y R-CORE-021 (ver §3.4). Las del ES-LPH llevan R-ES-301 y R-ES-302; las de RD, solo
  R-CORE (sin regla legal del país).

### 3.4 Reglas nuevas
| Regla | Qué dice | Referencia |
|-------|----------|------------|
| R-CORE-019 | La naturaleza del libro (oficial o de gestión) viaja con el plan y con cada informe; un marco solo admite los tipos de entidad que declara | REF-DEC-017 |
| R-CORE-020 | Los libros empiezan en `booksFrom`; antes de esa fecha no hay asientos; la apertura es única, cuadrada, aprobada (acta o documento) y con autor | REF-DEC-017 (Q6) |
| R-CORE-021 | El presupuesto es de solo inserción y está versionado por año y tipo, con fecha y referencia de aprobación | REF-DEC-017; REF-ES-014 (art. 14 b) |
| R-ES-301 | La comunidad rinde un plan de gastos e ingresos y sus cuentas, que aprueba la junta: lo cubren el informe de devengo frente a presupuesto y el de caja | REF-ES-014 arts. 14 b) y 20.1 |
| R-ES-302 | Fondo de reserva ≥ 10 % del último presupuesto ordinario: se avisa, no se bloquea | REF-ES-014 art. 9.1.f) |

## 4. Seguridad y aislamiento
| Riesgo | Mitigación | Test |
|--------|------------|------|
| Mezclar los fondos de la comunidad con los de la administradora (condición 4) | Una entidad por comunidad; asientos acotados por `entity_id`; `ORGANIZATION` sin marco admitido | `ENTITY_KIND_NOT_ALLOWED`; consulta con otra entidad sin resultados |
| Datos personales del propietario | `party` es solo una referencia (sistema y id), sin nombre ni documento | revisión de tipos; sin PII en errores |
| Apertura sin aprobar o duplicada | `actor` y `approvalRef` obligatorios; idempotencia por `name` | `OPENING_INVALID` y repetición idempotente |
| Asientos antes del inicio | `BEFORE_BOOKS_START` | unit y PG |
| Tocar documentos fiscales emitidos (condición 5) | la librería no emite ni modifica documentos; la corrección es una reversión | test existente R-CORE-003 |

## 5. Tests (TDD)
- Unit con `describe('[R-…]')`: R-CORE-019 a R-CORE-021, R-ES-301 y R-ES-302, y los informes con importes exactos y
  vigencias.
- Contrato memoria y PG para presupuesto, `party`, `booksFrom`, guardias de la 0009 y concurrencia de la apertura.
- Regresión: HS y Property sin cambios de comportamiento (marcos MIJEX `OFFICIAL`/`PLATFORM`).

## 6. Cortes
| Corte | Contenido | Migración |
|-------|-----------|-----------|
| 006a | Naturaleza y tipos admitidos, `booksFrom`, apertura, `party` y catálogo de eventos genérico | 0009 (parte de chart, entity y entry) |
| 006b | Marcos ES-LPH-GESTION y DO-CONDOMINIO-GESTION con sus eventos | — |
| 006c | Presupuestos e informes (devengo frente a presupuesto, caja, contrapartes, fondo de reserva) | 0009 (presupuesto); un solo fichero 0009 para todo |
| 006d | Property: alta de la comunidad o el condominio, eventos desde el registro 003 y pantallas de estados | spec propia en Property |

## 7. Despliegue y vuelta atrás
- La 0009 se aplica primero en la base de pruebas y después, en desarrollo, con copia y aprobación. Property y HS
  aplican las migraciones contables al arrancar: publicar la librería equivale a migrar ese entorno.
- Sin staging ni producción. Changeset MINOR.

## 8. Decisiones del dueño para aprobar el plan
- **P1** Plan de cuentas de §3.3 (códigos y nombres) para ES-LPH-GESTION y DO-CONDOMINIO-GESTION.
- **P2** Contraparte por asiento (`party`) para la morosidad, en lugar de subcuentas por propietario.
- **P3** Migración 0009 tal como está en §3.2.
- **P4** Cortes 006a–006c en la librería; el 006d, en una spec de Property.

## 9. Corte 006e: libros de gestión de la organización (propuesta, 2026-12-10)
**Núcleo (mijex-contable).**
- Marcos `ES-ORG-GESTION` y `DO-ORG-GESTION` (`nature: MANAGEMENT`, `entityKinds: ["ORGANIZATION"]`), en
  `src/frameworks/organization.ts`, con el mismo patrón que `community.ts`. `OFFICIAL` sigue rechazado para
  `ORGANIZATION` (`ENTITY_KIND_NOT_ALLOWED`).
- Sin migración: la 0009 ya admite entidades, marcos de gestión, `booksFrom`, apertura y `party`.
- Roles: `BANK`, `CASH`, `CLIENTS_RECEIVABLE`, `THIRD_PARTY_FUNDS` (pasivo), `DEPOSITS_HELD` (fianzas, pasivo),
  `SALES_TAX_PAYABLE`, `PURCHASE_TAX`, `WITHHOLDING_PAYABLE`, `WITHHOLDING_SUFFERED`, `SUPPLIERS_PAYABLE`,
  `OPENING_EQUITY`, `FEES_REVENUE` (honorarios y comisiones), `RENT_REVENUE` (inmuebles propios), `OTHER_REVENUE`,
  `EXP_OPERATIONS`, `EXP_STAFF`, `EXP_OTHER`.
- Eventos (importes dados; impuestos y retenciones calculados por fiscal-core):

| Evento | Asiento |
|--------|---------|
| `OpeningBalance` | D BANK, CASH, CLIENTS_RECEIVABLE / C SUPPLIERS_PAYABLE, THIRD_PARTY_FUNDS, DEPOSITS_HELD, OPENING_EQUITY |
| `OwnInvoiceIssued` | D CLIENTS_RECEIVABLE (`total`), WITHHOLDING_SUFFERED (`withheld`) / C FEES_REVENUE o RENT_REVENUE (`net`), SALES_TAX_PAYABLE (`tax`) |
| `ThirdPartyChargeIssued` | D CLIENTS_RECEIVABLE / C THIRD_PARTY_FUNDS (renta cobrada por cuenta del propietario) |
| `CollectionReceived` | D BANK o CASH / C CLIENTS_RECEIVABLE |
| `DepositReceived` / `DepositReturned` | D BANK / C DEPOSITS_HELD, y a la inversa |
| `OwnerSettled` | D THIRD_PARTY_FUNDS (`total`) / C BANK (`paid`), CLIENTS_RECEIVABLE (`feeOffset`: honorario descontado) |
| `SupplierInvoiceReceived` | D EXP_* (`net`), PURCHASE_TAX (`tax`) / C SUPPLIERS_PAYABLE (`payable`), WITHHOLDING_PAYABLE (`withheld`) |
| `SupplierPaid` | D SUPPLIERS_PAYABLE / C BANK o CASH |
| `TaxPaid` / `WithholdingPaid` | D SALES_TAX_PAYABLE o WITHHOLDING_PAYABLE / C BANK |

- Informes: los de 006c (`cashReport`, `partyBalances`) más el saldo de los fondos de terceros por propietario.

**Property (spec propia, como la 081).** Activación por organización (P5), un trabajo que contabiliza el registro 003
con la tabla de P7 (idempotente por `source.id`), una lista de revisión de lo no clasificado y una pestaña «Libros
(gestión)» que reutiliza las pantallas de la 081.

**Tests.** `[R-CORE-022]` (fondos de terceros como pasivo, nunca ingreso), `[R-CORE-023]` (tabla registro → evento y
revisión), cuadre exacto en céntimos y contrato en memoria y PG. Regresión de comunidades, HS y Property.

**Para aprobar:** P5 a P8 (clarify Q7) y los marcos y eventos de esta sección.
