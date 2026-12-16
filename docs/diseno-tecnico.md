# Diseño técnico — `mijex-contable`

> Documento vivo de **lo implementado en código**. Se actualiza en cada cambio o
> actualización del proyecto (ver §8, registro de cambios). Si este documento y el
> código discrepan, manda el código y se corrige el documento.
>
> Última actualización: 2026-11-16 · rama `main` · commit `62c4854`.

---

## 1. Propósito y alcance

Librería de **contabilidad** compartida por **MIJEX Property** y **MIJEX Home Services**.
Complementa a `@mijex/fiscal-core` (`mijex-fiscal`), que se encarga de lo fiscal: emisión,
numeración, VERI\*FACTU y e-CF. El alcance detallado se definirá en la primera spec
(`specs/001-…`).

### 1.1 Migración y reparto de responsabilidades

- Todo lo **contable** que hoy está en `mijex-home-services`, `mijex-property` o
  `mijex-fiscal` se traslada a esta librería. Después se **elimina del proyecto de
  origen**, una vez que la librería lo cubra con tests.
- En Property y HS, el módulo **Finanzas** se divide en dos:

```
Finanzas (Property / HS)
├── Contabilidad  →  mijex-contable
└── Fiscal        →  @mijex/fiscal-core (mijex-fiscal)
```

- La frontera entre contable y fiscal de cada pieza se decide en la spec de inventario,
  con el usuario. Los casos dudosos quedan `[verificar]`.

## 2. Principios y proceso

| # | Principio | Efecto en el diseño |
|---|-----------|---------------------|
| P1 | **No adivinar ni improvisar** | Cada regla contable, fiscal o legal tiene una fuente oficial del país (documento, artículo, versión y fecha) citada en su spec y en este documento. Sin fuente clara, se pregunta y se marca `[verificar]`. |
| P2 | **Legal y permitido** | Solo se implementa lo que la normativa del país permite. |
| P3 | **Multi-país desde el diseño** | Ningún país está fijo en el código. País, moneda, plan de cuentas, impuestos, tipos y reglas de asiento son **datos configurables y versionados por vigencia**. |
| P4 | **Configurable sin código** | Añadir un país, una moneda o un impuesto nuevo se hace desde la app, sin desarrollar código nuevo. |
| P5 | **Inteligente y dinámica** | Las reglas se resuelven en tiempo de ejecución según país, fecha y configuración. |

### 2.1 Fuentes oficiales por país

| País | Fuente | Ámbito | Web |
|------|--------|--------|-----|
| España | ICAC | Normativa contable | icac.gob.es |
| España | BOE | Legislación española | boe.es |
| España | Agencia Tributaria (AEAT) | Normativa tributaria | agenciatributaria.es |
| R. Dominicana | DGII | Impuestos internos | dgii.gov.do |
| R. Dominicana | ICPARD | Normativa contable / profesional | icpard.org |

Las copias de los documentos se guardan en `docs/referencias/<país>/`. Para añadir
un país nuevo, primero se definen sus fuentes oficiales en esta tabla.

### 2.2 Regla, referencia y test en todo desarrollo

Cada desarrollo entrega una **regla** (`docs/reglas/`, ID `R-<ÁMBITO>-NNN`), su
**referencia oficial** (`docs/referencias/`, ID `REF-<PAÍS>-NNN`) y al menos un **test**
con el ID de la regla en el nombre. La cadena regla → referencia → test es obligatoria
(`AGENTS.md` §1).

### 2.3 Países

Cada país queda definido en una ficha (`docs/paises/<ISO>.md`) antes de implementar
nada: marco contable, plan de cuentas, moneda, ejercicio, libros, impuestos,
retenciones, cierre, conservación, informes y frontera con `mijex-fiscal`. Cada campo
lleva su referencia oficial. Primeros países: **España (ES)** y **República Dominicana
(DO)**, ambas fichas en definición.

- Todo lo que se implemente sigue **SDD** (skill `/sdd`): `spec.md` → `clarify.md` →
  `plan.md` → `tasks.md` → implementar → verificar, con artefactos en `specs/NNN-slug/`.
- Toda implementación sigue **TDD** (skill `test-driven-development`): test que falla →
  código mínimo → refactor.
- Commits, PRs, push y cambios de rama los decide el usuario.

## 3. Arquitectura

Paquete `@sotojosedev/contable-core` (privado, sin publicar). Es TypeScript ESM estricto, con
la misma forma que `mijex-fiscal`:
- núcleo de dominio (`src/core`);
- puerto de almacén (`LedgerStore`) con implementaciones en memoria (`src/testing`) y en
  PostgreSQL (`src/persistence/pg`);
- tests de contrato comunes a los dos almacenes.

El motor **no conoce países, cuentas ni eventos concretos**: planes de cuentas y reglas de
asiento son datos por marco contable (p. ej. `ES-PGC-PYMES`, `DO-NIIF-PYMES`), versionados por
vigencia (R-CORE-005).

## 4. Módulos

| Módulo | Qué hace |
|---|---|
| `core/types.ts` | Entidad contable (multiempresa y por país), plan, cuenta, regla de asiento, evento de negocio, asiento, balance |
| `core/ledger.ts` | `createLedger`: `registerEntity` (idempotente por sistema y ref; tipo admitido por el marco y `booksFrom`, R-CORE-019/020), `registerChart` + `approveChart` (solo un plan aprobado admite asientos; la versión nueva cierra la anterior; naturaleza y tipos admitidos), `registerRule`, `post` (R-CORE-002/004; contraparte `party`), `open` (apertura única, R-CORE-020), `reverse` (R-CORE-003), `entries`, `trialBalance`, `registerBudget`/`budget` (R-CORE-021), `partyBalances` (morosidad) |
| `core/errors.ts` | `LedgerError` con códigos tipados |
| `frameworks/community.ts` | Spec 006: marcos de **gestión** (no oficiales) `ES-LPH-GESTION` y `DO-CONDOMINIO-GESTION` para entidades `COMMUNITY`, con su catálogo `COMMUNITY_EVENTS` (devengo: cuotas, derramas, cobros, anticipos, gastos por partida, pagos, retenciones dadas, fondo de reserva, otros ingresos y apertura) |
| `reports/management.ts` | Spec 006: `budgetReport` (devengo frente a presupuesto, R-ES-301), `cashReport` (caja) y `reserveFundStatus` (R-ES-302); cada informe lleva su naturaleza y su criterio |
| `operations/index.ts` | Registro de operaciones de organizaciones (spec 003, R-CORE-012/013): `record` idempotente por origen, `recordCorrection` (mismo dato → idempotente; dato distinto → reversión + versión nueva enlazadas), `recordReversal`, `current`, `list`, `trace` y `exportOperationsCsv`. Ocho tipos (con `WITHHOLDING` y `FEE_ACCRUAL`) y cinco naturalezas del importe (`OPERATION_NATURES`). Resultado fiscal verificado (`FiscalResultEnvelope`, spec 004c) con las reglas de fiscal-core que lo decidieron (`ruleRefs`, R-CORE-018, spec 005) |

En el cambio incompatible en curso (REF-DEC-023), `OperationsStore.transaction` serializa y confirma
atómicamente por organización y origen. `current`, `recordReversal`, `trace` y
`exportOperationsCsv` requieren organización. Esta delimitación no sustituye la autorización
que debe realizar la aplicación.

**Reglas fiscales:** esta librería no tiene ninguna. `@mijex/fiscal-core` es la única fuente autorizada (spec 014 de
`mijex-fiscal`; spec 005 de aquí retiró el catálogo propio, que existió de la spec 003 a la 004b).

## 5. Persistencia

Esquema `contable` (migración `0001_core.sql`), aplicado con el `migrate` de `fiscal-core`
(reutilizado, con la opción `schema`):
- `entity`, `chart`, `account`, `posting_rule`, `journal_entry` y `journal_line`;
- importes BIGINT con `CHECK` (≥ 0 y un solo lado por línea);
- índice único de idempotencia (entidad, origen, nombre);
- una sola reversión por asiento;
- triggers de solo inserción (`reject_mutation`, `chart_guard`, `posting_rule_guard`,
  `account_draft_only`);
- cuadre por asiento con un *constraint trigger* diferido;
- un solo plan aprobado abierto por marco y una sola regla abierta por evento (índices
  parciales).

Registro de operaciones y catálogo fiscal (spec 003):
- `0003_operation_records.sql`: `operation_record` de solo inserción (trigger `operation_record_immutable`) y sus enlaces;
- `0004_operation_record_v2.sql`: naturaleza, versión por origen, reversión única con motivo y los tipos nuevos;
- `0005_fiscal_rule_catalog.sql` y `0006_fiscal_rule_review.sql`: catálogo fiscal (histórico; no se modifican);
- `0007_operation_record_fiscal.sql`: resultado fiscal (`fiscal jsonb`, con `ruleRefs` desde la spec 005);
- `0008_drop_fiscal_rule_catalog.sql` (spec 005): elimina `fiscal_rule` y `fiscal_rule_review_guard()`; aborta si la
  tabla tiene filas y no usa `CASCADE`.

Libros de gestión (spec 006):
- `0009_management_books.sql` (aditiva): `chart.nature` y `chart.entity_kinds` (por defecto OFFICIAL y PLATFORM),
  `entity.books_from`, contraparte `journal_entry.party_system`/`party_ref` (juntas o ninguna, con índice parcial),
  una sola apertura vigente por entidad (índice único parcial), grupos `CASH` y `RESERVE_FUND`, y `budget` /
  `budget_line` de solo inserción. Aplicada en desarrollo (`mijex_contingencia_dev`, `mijex_property`) el 2026-11-25, con copia.
- La integración PostgreSQL migra desde un esquema vacío y comprueba además la actualización desde `0008` con datos
  existentes. La prueba usa una transacción que revierte su esquema de prueba.

La CI de la librería incluye PostgreSQL 17 efímero, como la configuración de Property, y ejecuta `lint`, `typecheck`,
unitarias, integración PostgreSQL, `build` y `knip`. La URL apunta a una base de pruebas dedicada; si falta o falla la
conexión, las pruebas PostgreSQL fallan. `knip` excluye únicamente los directorios de skills de los agentes.

## 6. Integraciones

- `@sotojosedev/fiscal-core`, enlazado en local (`file:../wt-fiscal-contingencia`) hasta que se publique la 0.5.0. Se
  reutilizan `migrate` (`@sotojosedev/fiscal-core/pg`), el dinero (`formatMinor`, `parseMinor`) y los estados fiscales
  (`FISCAL_STATUSES`, `SUBMISSION_STATUSES`).
- **Home Services:** modo sombra (spec 039: réplica idempotente del registro de hechos y comparador por rol) y
  Contabilidad leída de la librería (spec 040). La librería genera los formatos DGII 606/607/608 y el IR-17.
- **Property:** registro de operaciones de organizaciones (spec 003) con el resultado fiscal de fiscal-core
  (`FiscalResultEnvelope`, specs 004c y 005).
- HS y Property aplican las migraciones del esquema `contable` al arrancar: publicar una versión de la librería
  equivale a migrar ese entorno.

## 7. Pendiente y decisiones abiertas

| Tema | Estado | Quién decide |
|------|--------|--------------|
| Staging y producción (001 T12c, 005 T060) | Parado: MIJEX solo en desarrollo (dueño, 2026-11-22). | Dueño |
| Publicar la versión mayor de esta librería y fiscal-core 0.5.0 | Pendiente; hasta entonces, enlaces `file:`. | Dueño |
| Multiempresa: libros de organizaciones y comunidades | Spec 006 en clarify (Q1–Q6); fuentes ES: LPH (REF-ES-014) y CCom art. 25 (REF-ES-015); condominio de RD sin fuente autorizada. | Dueño |
| Norma General 02-2026 (REF-DO-038): sin retención de la 02-05 entre sociedades con e-CF | R-DO-005 verificada (REF-DO-040/041); falta llevarla al catálogo de fiscal-core (propuesta, verificación y publicación por personas distintas). | Verificador y publicador del catálogo |
| Spec 062 de Property (R-CORE-016 y R-CORE-017) | Cortes 062a–062f hechos y migración E aplicada en desarrollo (2026-11-21). La retirada de la 021/054 espera reglas publicadas en fiscal-core; expediente de verificación en `mijex-fiscal/specs/014-…/fichas/alquiler-004.md` §4. | Verificador y publicador del catálogo |
| CI con PostgreSQL 17 y exclusión específica de skills en `knip` | Configurada; pendiente de verificar su primera ejecución en GitHub. | — |

## 8. Registro de cambios

| Fecha | Cambio | Spec | Secciones afectadas |
|-------|--------|------|---------------------|
| 2026-11-16 | Creación del proyecto; skills copiadas de `mijex-fiscal` a `.claude/skills/`; creado este documento. | — | Todas |
| 2026-11-16 | Definidos el propósito (librería contable para Property y HS) y los principios P1–P5 (fuentes oficiales, legalidad, multi-país configurable sin código). | — | §1, §2 |
| 2026-11-16 | Añadida la tabla de fuentes oficiales por país (ES: ICAC, BOE, AEAT; RD: DGII, ICPARD). | — | §2.1 |
| 2026-11-16 | Decisión: todo lo contable de HS, Property y mijex-fiscal migra a esta librería y se limpia en origen; Finanzas se divide en Contabilidad y Fiscal. | — | §1.1 |
| 2026-11-16 | Creados `AGENTS.md`, `CLAUDE.md`, los catálogos `docs/reglas/` y `docs/referencias/` y las fichas de país `docs/paises/` (ES y DO en definición). Regla obligatoria: regla + referencia + test en todo desarrollo. | — | §2.1, §2.2, §2.3 |
| 2026-11-16 | Estándar profesional en `AGENTS.md` §6: seguridad ante todo, reutilización, eficiencia y calidad. | — | §2 |
| 2026-11-16 | Instalado el skill `supabase-postgres-best-practices` (supabase/agent-skills v1.1.1) aquí, en HS, en Property y en mijex-fiscal; obligatorio en todo trabajo de esquema, migraciones, índices y SQL. | — | §2 |
| 2026-11-16 | Instalados los skills de España `es-autonomous-worker`, `es-corporate-tax`, `es-vat-return` y `spain-bookkeeping` (openaccountants). Verificadas las fuentes dominicanas (REF-DO-001…019), creado el skill propio `do-contabilidad` con niveles de confianza A–D y rellenada parcialmente la ficha `docs/paises/DO.md`. Hallazgo: la Ley 30-26 (18/06/2026) cambia las retenciones (alquiler y honorarios del 10 % al 15 % desde el 01/07/2026), los recargos y los anticipos. | — | §2.1, §2.3 |
| 2026-11-16 | Plan de contingencia ES/DO aprobado. Spec 012 de `mijex-fiscal` implementada en el worktree `wt-fiscal-contingencia` (rama `feat/contingencia-fiscal`, versión 0.5.0 sin publicar), con 632 tests en memoria y 232 en PostgreSQL. Reglas R-DO-001…004 y R-ES-001…004 implementadas; referencias REF-DO-020…024 y REF-ES-001…003 con copia oficial. Pendiente: fase de dinero y retenciones (HS/Property) e integración en las apps. | fiscal 012 | §2.1 |
| 2026-11-17 | Commit local `099ef3d` de la spec 012 en `wt-fiscal-contingencia`. Fase 1 (dinero y retenciones): HS spec 036 (retenciones RD versionadas por vigencia, ITBIS sobre el ITBIS facturado, PUT con motivo y `auditInTx`, versiones inmutables por trigger, sumas de la liquidación en bigint) y Property spec 077 (`fromMinorUnits` exacto, impuesto y retención redondeados half-up, semilla v1 muerta borrada). Nuevas R-CORE-001, REF-DEC-001 y REF-DEC-002; R-DO-005 y R-DO-006 implementadas. Pendiente: `round2` de la contabilidad de HS (spec 037 o migración a esta librería). | HS 036, Property 077 | §2.2 |
| 2026-11-17 | Fase 3, Property spec 078: avisos fiscales reales (campana + email a ORG_ADMIN o a la plataforma según el emisor, deduplicados), estados traducidos (CONTINGENCIA, POR_CONFIRMAR), leyenda oficial de contingencia en el PDF, Centro de Control Fiscal `/admin/fiscal-control/*` (motivo obligatorio, auditoría, alcance por país, rate limit) y la pestaña «Control fiscal». La librería expone `PlatformFiscalCore.contingency`. Verificación: 420 unitarios, 31 e2e y 318 tests del frontend en verde. | Property 060, fiscal 012 | §6 |
| 2026-11-17 | Fase 4, HS spec 038: avisos fiscales al técnico y a los admins de su país (tipo FISCAL obligatorio, sin duplicar en BD), Centro de Control (consulta sin reenvío, reintento con motivo, cronología, OFV/serie B, incidencias ES; `auditInTx`; rate limit), listado sin N+1 (`listDocuments({ ids })`) y leyenda en el PDF. Librería: `noticeContent` común (Property lo reutiliza) y QR R-DO-007 (versión 8 o la mínima superior con la URL completa, comprobada por lectura; pendiente de confirmar con la DGII, REF-DEC-003). | HS 038, fiscal 012 | §6 |
| 2026-11-17 | Spec 001 (Clarify: multiempresa y por país; PGC/PGC PYMES en ES y NIIF PYMES en RD; 606/607/608 e IR-17 aquí; persistencia como mijex-fiscal). Fase 1a implementada: motor `createLedger`, almacenes en memoria y PostgreSQL (esquema `contable`, migración 0001), R-CORE-002…005 con 16 pruebas de contrato en memoria y 19 en PostgreSQL. Copias oficiales del PGC y del PGC PYMES (REF-ES-004/005). `fiscal-core` gana `migrate({ schema })` para reutilizarlo. | 001 | §3, §4, §5, §6 |
| 2026-11-17 | Propuesta de la fase 1b (`specs/001-…/propuesta-fase-1b.md`): correspondencia de las 21 cuentas de HS con el PGC PYMES (códigos y nombres literales del BOE) y con un plan propio NIIF PYMES para RD, y reglas por evento. Sin cargar: pendiente del contador y del usuario. | 001 | — |
| 2026-11-17 | Spec 002: conciliación bancaria común en `src/reconciliation` (lector de extractos con importes exactos, errores por línea y huella compatible con Property; casado con política por app; reparto en bigint). R-CORE-006/007, REF-DEC-005. Las apps aún no lo usan (T05, con confirmación). | 002 | §4 |
| 2026-11-17 | Spec 002 conectada: HS y Property usan el lector y el casado comunes (adaptadores finos; HS conserva su huella; Property, la suya, que es la de la librería). Librería: `requireDescription`, `tieBreak`, sin recortes. | 002 | §4, §6 |
| 2026-11-17 | Fase 1b: marcos ES-PGC-PYMES y DO-NIIF-PYMES como datos (`src/frameworks/`), 15 eventos de MIJEX con roles, R-ES-101…115 y R-DO-101…115. Verificado con normas oficiales: ICAC 10/02/2021 (BOE-A-2021-2155; agente = comisión), PGC NRV 14.ª, RD 1515/2007 art. 3.1 y cuadro oficial (tests contra él), ICPARD Res. 002/2010 (NIIF PYMES). Decisión del usuario: no esperar al contador (REF-DEC-006). 41 pruebas unitarias y 20 en PostgreSQL. | 001 | §4 |
| 2026-11-17 | Fase 2 (HS spec 039): modo sombra. HS replica su mayor en los libros de MIJEX por país (traductor puro, réplica idempotente con job y script, comparador por rol); verificado en memoria y con PostgreSQL real. Librería: `charts`, `entryBySource`, `ensureFramework`, `frameworkForCountry`. | 001 | §4, §6 |
| 2026-11-17 | Informes en la librería: cuenta de resultados y balance de situación por entidad, en bigint, sin heurísticas de códigos (contra-ingreso por lado normal; coste de ventas como grupo de la cuenta en el plan; migración 0002). 45 pruebas unitarias y 21 en PostgreSQL. | 001 | §4, §5 |
| 2026-11-17 | Retirada del mayor de HS, fase 1 (HS spec 040): Contabilidad de HS (plan, diario, comprobación, resultados, balance e IVA/ITBIS) sale de la librería; HS conserva `journal_entries` como registro transaccional de hechos. Librería: `countEntries` y filtro `sourcePrefix`; diario del más reciente al más antiguo. Pruebas de contabilidad de HS sin cambios y en verde. | 001 | §4, §6 |
| 2026-11-17 | Formatos DGII 606/607/608 en la librería (`src/reports/do/dgii.ts`, R-DO-201…204), verificados con las normas 07-2018, 10-2018 y 05-2019, los instructivos (2025-2026) y las plantillas oficiales (copias y extracto en `docs/referencias/do/`). HS los usa (spec 040 fase 2), con importes exactos; el 608 pasa a la fecha de anulación y el 607 excluye el consumo inferior a RD$250.000. Pendientes [verificar]: e-NCF de 13 posiciones y remisión de e-CF. | 001 | §4 |
| 2026-11-17 | Documentos oficiales e-CF (Informe Técnico v1.0 y Formato ANECF, REF-DO-032/033): e-NCF de 13 posiciones (R-DO-205); sin exención de 606/607 para e-CF; un e-CF enviado se corrige con E34. HS spec 040 fase 3: `ledger_accounts` archivada (reversible), validación de cuentas contra la librería. Pendiente: e-CF 41 para técnicos no registrados (NG 05-2019 art. 7). | 001 | §4, §6 |
| 2026-11-17 | HS spec 037 corte 1 (R-CORE-001/002): el registro de hechos de HS (`postEntry`) pasa a céntimos exactos (decimal half-up) con cuadre en bigint; la reversión y el ajuste de lo liquidado, sin `number`. Quedan los cortes 2–4 (aritmética de cada `postX` y otros servicios). | HS 037 | §6 |
| 2026-11-18 | HS spec 041 (Specify): análisis de la intermediación fiscal de servicios y materiales frente a las fuentes oficiales (RD 1619/2012 art. 5, RIRPF arts. 75/76/95, LIVA art. 78, NG 05-2019 art. 7, instructivo de delegación e-CF). Incompatibilidades: retención automática por MIJEX en DO, MIJEX como comprador y revendedor de materiales, riesgo de duplicar ventas de materiales. Pendiente del Clarify. | HS 041 | §4 |
| 2026-11-18 | HS spec 041 T4: con `INTERMEDIATION_V2` (apagada en producción), la liquidación decide el agente de retención por servicio con `determineWithholdingAgent` (fiscal-core): MIJEX no retiene en DO salvo regla vigente; régimen desconocido → revisión manual; cada servicio guarda agente y regla. | HS 041 | §4 |
| 2026-11-18 | Evento `SupplierPassThroughPaid` (R-CORE-009): suplido pagado al proveedor por cuenta del cliente, contra fondos de terceros, sin ingreso, gasto ni impuesto. `MaterialsSold` queda para la reventa con margen. | 001 / HS 041 | §3 |
| 2026-11-18 | HS spec 041 T5/T6: partidas con tipo, vendedor, modo e impuesto; `MaterialsSold` solo para la reventa de MIJEX; órdenes en suplido (`supplyMode`) contra fondos de terceros y fuera del 606; con `INTERMEDIATION_V2`, el 606 de MIJEX sin liquidaciones a técnicos. | HS 041 | §4 |
| 2026-11-18 | fiscal-core: XML E41 (Comprobante de Compras, R-DO-302), sin `TipoIngresos`, con el vendedor identificado y el 100 % del ITBIS retenido; valida contra el XSD oficial e-CF 41. Los XSD oficiales E31, RFCE y ACECF no compilan en libxml (tipo sin definir, expresiones regulares de .NET): bloqueo externo ya conocido. | HS 041 | §4 |
| 2026-11-18 | HS spec 041 T7: E41 de MIJEX desde la orden de compra en reventa, con verificación manual (NG 05-2019 art. 7 párr. I), 100 % del ITBIS a 2140 y en el 606. `PurchaseInvoiced` gana `itbisWithheld` (cambio incompatible de evento; solo lo usa HS). | HS 041 | §3, §4 |
| 2026-11-18 | HS spec 041 T5 (editor «Lo vende»; propuesta de compra solo con lo que compra MIJEX) y T8 (detalle y referencias por servicio en la liquidación). | HS 041 | §4 |
| 2026-11-18 | HS spec 037 corte 2: todo `ledger.ts` en céntimos exactos (sin `round2` ni `Number`); refactorización cubierta por las suites del mayor. HS spec 041: el PDF de la liquidación muestra el detalle por servicio. | HS 037 / 041 | §6 |
| 2026-11-18 | HS spec 037 corte 3: deudas de efectivo, notas de crédito (impuesto proporcional half-up exacto: 0,045 → 0,05), reembolsos, estados de cuenta, desglose de factura y ganancias en céntimos exactos. Pendiente de decisión: reparto del céntimo entre varios técnicos. | HS 037 | §6 |
| 2026-11-18 | IR-17 en la librería (R-DO-206, `src/reports/do/withholdings.ts`): retenciones de ISR del mes desde el mayor (movimiento neto de la cuenta, las reversiones restan), vencimiento el día 10 del mes siguiente; el ITBIS retenido se informa con [verificar] (la página oficial no da su formulario ni plazo). Spec 001: T12 (desarrollo), T13, T15 y T16 cerradas; producción pendiente de aprobación. | 001 | §4 |
| 2026-11-18 | HS spec 037 cortes 3b y 4: `roundMoney` como único redondeo (decimal exacto) en lugar de 14 `round2` en coma flotante. HS: el IR-17 sale de la librería (R-DO-206), incluido el ITBIS retenido de los E41, con las notas [verificar]. | HS 037 / 040 | §4, §6 |
| 2026-11-18 | Spec 003: registro de operaciones de organizaciones (no son sus libros oficiales, REF-DEC-008). Incluye registro idempotente, separación por organización, trazabilidad, CSV y obligaciones por tipo con bloqueo de la emisión automática si no están determinadas; PostgreSQL con la migración 0003. HS: reparto entre técnicos con `allocate` (R-CORE-011) y banderas apagadas en las pruebas. Desarrollo: base `mijex_contingencia_dev` con las migraciones de la rama y `CONTABLE_ENABLED`/`INTERMEDIATION_V2` activos. | 003 / HS 037 | §3, §6 |
| 2026-11-18 | Spec 003: catálogo de reglas fiscales y `decideFiscalIssuance` por operación (REF-DEC-009: tres estados de validación; en producción solo VERIFIED; MANUAL_REVIEW solo de esa emisión; sin documento fiscal cuando el tratamiento lo indica). Propuesta de integración en Property pendiente de aprobación. | 003 | §3 |
| 2026-11-19 | mijex-fiscal spec 013 (facturación convencional ES; R-ES-203; F21): régimen de facturación del emisor con exclusión del RRSIF verificada, factura sin remisión (`NOT_SUBMITTED`), series por tercero, huella SHA-256, corrección solo con rectificativa y `previewDocument`. Migración 0019 aditiva. Verificación: 688 unitarias y 265 PG en verde, cobertura del 94,9 % (unit) y 97 % de líneas (PG). Property y HS sin cambios de comportamiento; la integración va en la fase 4 de la 055. | mijex-fiscal 013 / Property 055 | — |
| 2026-11-21 | Property spec 055 fases 4 a 7 (worktree `wt-prop-contingencia`, rama `feat/contingencia-fiscal`): decisión fiscal persistida por cuota (R-ES-202, R-DO-403) con el sistema por datos; la factura convencional fuera del RRSIF la expide la librería (R-ES-203, `spainInvoicing`), y Property no numera con el motor; retenciones por cuota y por cobro (`WithholdingDecision`) y obligaciones tributarias por cuenta del propietario; verificación de preparación y activación por organización. Migraciones C y D ejecutadas en desarrollo con aprobación. Sin cambios en `@mijex/fiscal-core`. | Property 055 / mijex-fiscal 013 | — |
| 2026-11-21 | Reglas R-CORE-016 (alquiler pactado en neto, *gross-up*) y R-CORE-017 (fuente única de retenciones, regla del día del pago) y REF-DEC-012, para la spec 062 de Property (plan aprobado, sin implementar). La base fiscal del *gross-up* y los casos F-1 a F-5 quedan `[verificar]` con el asesor. | Property 062 | — |
| 2026-11-21 | Property spec 062, cortes 062c y 062d (rama `feat/contingencia-fiscal`): fuente única de retenciones por país con la regla del día del pago (R-CORE-017) y contrato NETO con *gross-up* (R-CORE-016, `netRentMath`). Sin cláusula de traslado confirmada, sin retención determinada o sin la validación F-2/F-4/F-5 del país, la cuota queda en `PENDING_FISCAL_REVIEW`: sin número, sin documento y sin cobro (409), hasta «Resolver». Lo cobrado de más por un tipo del día mayor que el previsto pasa a saldo a favor. Si cambia el tipo en una cuota con *gross-up*, se retiene lo legal con el aviso `net_not_preserved`; la regularización espera a la validación de F-3. Migración E ejecutada en desarrollo con aprobación. | Property 062 | — |
| 2026-11-21 | Property spec 062, cortes 062e y 062f:<br>• Validaciones fiscales por país (F-1 a F-5) como datos, en `/admin/fiscal/validations`. Solo PLATFORM_ADMIN del país, con referencia legal, revisor y fecha; una vigente por tema; auditadas.<br>• Interfaz: pacto BRUTO/NETO y cláusula de traslado; cuota en revisión con «Resolver»; desglose con neto pactado y neto del propietario; Finanzas → Retenciones sobre `WithholdingDecision`.<br>• La retirada de las rutas y registros de la 021/054 queda aplazada por decisión del dueño, hasta auditar las reglas de cada entorno y su equivalencia con la 055. Por eso R-CORE-017 no está completa en Property: en desarrollo ningún país usa aún la fuente única. | Property 062 | — |
| 2026-11-18 | Property: registro de operaciones de la organización (spec 003 T4a) en `/api/v1/operations`, con lista, trazabilidad, documentos externos y CSV, separado por organización (prueba e2e). La emisión con el catálogo (T4b) espera la aprobación del usuario. | 003 | §3 |
| 2026-11-19 | Property, spec 003 T4b (aprobada por el usuario): `fiscalRuleCatalog.ts` inventaría el tratamiento actual (ES/DO × tipo de organización × ARRIENDO/COMUNIDAD/OTRO, factura fiscal, APPROVED_PENDING_VERIFICATION) y `issuePendingWithFiscalCore` llama a `decideFiscalIssuance` antes de cada emisión. Un alquiler con `RentalTaxRule` validada, activa y con referencia normativa cuenta como VERIFIED. Si no se emite, esa factura pasa a `fiscalHold = HELD` con el motivo (`fiscalHoldReason`) y la auditoría `INVOICE_FISCAL_HELD`. Bandera `FISCAL_RULE_GATE`: activa fuera de producción, donde nada cambia; en producción solo con `1`. | 003 | §3 |
| 2026-11-22 | Spec 003, corte 2 (REF-DEC-013): corrección por reversión y naturaleza del importe en la librería (migraciones 0004 y 0005, catálogo fiscal en datos). En Property: orígenes nuevos con naturaleza (recibos, retenciones, pagos fiscales, transferencias, gastos como factura de proveedor), registro al ocurrir y recuperación paginada (`POST /operations/sync`), honorarios devengados por mes cerrado, liquidación guardada al propietario (`owner_settlements`, compensación del honorario enlazada al devengo y a la transferencia), bloqueo de la edición de cuotas con número fiscal (409), pestaña «Registro de operaciones» en Finanzas y tarjeta del catálogo en la consola. 0001–0005 aplicadas en las bases de desarrollo de la rama (`mijex_property`, `mijex_contingencia_dev`) con copia previa; la migración Prisma de la liquidación, solo en la base e2e. | 003 | §4, §5 |
| 2026-11-22 | Property spec 080 (rama `feat/contingencia-fiscal`): excepciones fiscales verificables, sin porcentajes. La organización propone y la plataforma del país valida (nunca quien propone); una excepción exime (exención, no sujeción, tipo cero) o remite a una regla validada; lo indecidible va a revisión. Se retiran el tipo libre del perfil y los ajustes de la organización de la 021 (409; revisión si cambiaban el resultado). Las cuotas al 0 % envían a fiscal-core su código del documento como dato por país (`fiscal_document_qualifications`, REF-ES-012 y REF-DO-036); sin código, retenidas. Migraciones aplicadas en `mijex_property` con copia previa y aprobación. Sin cambios en la librería ni en `@mijex/fiscal-core`; anotado para fiscal-core: el tipo cero de ES (S1 al 0 %) aún no se admite. | Property 080 | — |
| 2026-11-22 | Corrección de citas: R-CORE-016 (RIRPF art. 100) y R-CORE-017 (RIRPF art. 78.1) citaban REF-ES-011 (Ley 35/2006 del IRPF); el RIRPF es REF-ES-009. Artículos 78.1 y 100 comprobados en la copia oficial y añadidos a REF-ES-009. Sin cambios en el contenido de las reglas. | Property 062 | — |
| 2026-11-22 | Constitución SDD v1.1.0 ratificada por el dueño con K12 (REF-DEC-014, AGENTS.md §7): tratamiento fiscal solo con regla validada, excepciones sin porcentajes y sin autoaprobación, frontera con `@mijex/fiscal-core`, revisión sin bloquear cobros y pagos, documentos emitidos inmutables. Pruebas `[K12]` en `tests/operations/k12.test.ts` (5, sobre lo que ya se cumple) y 4 `todo` con los incumplimientos conocidos I-K12-1 a I-K12-4. | SDD | — |
| 2026-11-22 | Spec 004a (K12, REF-DEC-015) · **cambio incompatible** (MAJOR) en `decideFiscalIssuance`: `IssuanceQuery.mode` (`LIVE` \| `SIMULATION`) sustituye a `deployment`. En LIVE, en cualquier entorno, solo emite una regla VERIFIED con referencia; una pendiente va a `MANUAL_REVIEW` (`RULE_NOT_VERIFIED`). En SIMULATION la decisión sale `simulated: true`. Único consumidor: Property (rama `feat/contingencia-fiscal`), adaptado en el mismo corte: el modo sale del núcleo fiscal en uso (kit de pruebas → simulación; librería real → LIVE), nunca del entorno; se retira la bandera `FISCAL_RULE_GATE`; una decisión simulada nunca emite con la librería real. Cierra I-K12-1. | 004 | §4 |
| 2026-11-22 | Spec 004b (K12, REF-DEC-015) · **cambio incompatible** (MAJOR) en el catálogo fiscal: `addVersion` se sustituye por `propose` (pendiente o no determinada), `verify` (con referencia) y `reject`; nadie revisa su propia propuesta (`SELF_VERIFICATION`) y solo se revisa la última propuesta pendiente (`STALE_PROPOSAL`). Estado nuevo `REJECTED`. Un documento real usa la última versión verificada o no determinada. Migración **0006** (aditiva): `proposed_by`, `reviewed_by`, `reviewed_at`, CHECK de revisión y trigger `fiscal_rule_review_guard` (la siembra ni una inserción directa pueden verificar). Property adaptado: rutas `/admin/fiscal/rule-catalog/versions`, `/verify` y `/reject` con dos PLATFORM_ADMIN del país, auditadas, y la consola con «Proponer», «Verificar» y «Rechazar». Cierra I-K12-3. | 004 | §4 |
| 2026-11-22 | Spec 004c (K12, REF-DEC-015) · contrato público `FiscalResultEnvelope` (`contractVersion` 1, MINOR: opcional) en `OperationInput.fiscal`: el registro verifica procedencia (`FISCAL_CORE` o `EXTERNAL`, este solo manual), versión, estado (los de fiscal-core), ámbito (organización, país, número) e integridad (SHA-256; si llega el contenido, se comprueba), con errores `FISCAL_PROVENANCE`, `FISCAL_VERSION`, `FISCAL_STATUS`, `FISCAL_SCOPE` y `FISCAL_INTEGRITY`. Guarda el sobre sin el contenido y si es definitivo (envío aceptado o sin obligación de remitir, documento vigente); un cambio es una corrección. CSV con `documento_fiscal` y `fiscal_definitivo` al final. Migración **0007** (aditiva). Property envía el sobre de las cuotas emitidas con la librería, con la huella de la serialización canónica del documento de fiscal-core (decisión del dueño: provisional hasta la huella oficial, spec de Q4). Cierra I-K12-4. | 004 | §4 |
| 2026-11-23 | Spec 005 (K12, REF-DEC-016) · **cambio incompatible** (MAJOR): se retiran el catálogo fiscal y la decisión de emisión (`createFiscalRuleCatalog`, `createMemoryFiscalRuleStore`, `createPgFiscalRuleStore`, `decideFiscalIssuance` y sus tipos; códigos `SELF_VERIFICATION` y `STALE_PROPOSAL`). Viven en `@mijex/fiscal-core` (spec 014: propuesta, verificación y publicación por tres personas; referencia de la regla en cada documento). Ningún consumidor los usaba (búsqueda en todos los repositorios; compilación de Property y HS). Migración **0008**: elimina `contable.fiscal_rule` (vacía en todas las bases; sin dependencias externas) y aborta si tuviera filas; aplicada en `mijex_property` y `mijex_contingencia_dev` con copia previa. `FiscalResultEnvelope` gana `ruleRefs` opcional (R-CORE-018, código `FISCAL_RULE_REF`); Property lo rellena con las referencias de fiscal-core. Cierra I-K12-2 en esta librería. Pendiente del dueño: staging/producción y publicación de la versión mayor. | 005 | §4, §5 |
| 2026-11-24 | §6 al día (HS y Property ya integrados; lo que se reutiliza de fiscal-core) y §7 con las decisiones abiertas. Borrada la copia antigua `skills-lock 2.json`. | — | §6, §7 |
| 2026-11-24 | 001 T12b cerrada en desarrollo: `CONTABLE_ENABLED=1` en HS y migraciones 0001–0008 con huella idéntica en `mijex_contingencia_dev` y `mijex_property`. Staging y producción pasan a T12c (parada). | 001 | §7 |
| 2026-11-24 | R-DO-206: el IR-17 vence el siguiente día laborable si el día 10 es fin de semana o feriado (REF-DO-037, Calendario del Contribuyente 2026); `buildIr17Summary` acepta `holidays` (MINOR). Referencias REF-DO-038 (Norma 02-2026) y REF-DO-039 (Norma 02-05) con copias. | 001 | §7 |
| 2026-11-24 | R-DO-206: el ITBIS retenido vence con la declaración jurada mensual del ITBIS, el día 20 o el siguiente laborable (Decreto 293-11 arts. 24 y 25 párr. III); `Ir17Summary.itbisWithheldDueDate` (MINOR). Sin `[verificar]` en el IR-17. | 001 | §7 |
| 2026-11-24 | Spec 006 (multiempresa) abierta: spec y clarify Q1–Q6. Referencias REF-ES-014 (LPH) y REF-ES-015 (CCom) con copias; REF-DO-002 con el texto literal de la Ley 30-26 art. 17 (15 % confirmado). | 006 | §7 |
| 2026-11-25 | Spec 006 (REF-DEC-017), cortes 006a–006c · MINOR: libros **de gestión** de comunidades (ES-LPH-GESTION) y condominios (DO-CONDOMINIO-GESTION); naturaleza del plan y tipos de entidad admitidos (R-CORE-019), `booksFrom` y apertura única aprobada (R-CORE-020), contraparte por asiento y `partyBalances`, presupuesto versionado (R-CORE-021), informes de devengo frente a presupuesto, caja y fondo de reserva (R-ES-301, R-ES-302). Organizaciones y propietarios sin libros. Migración 0009, probada en la base de pruebas. Spec 007 (régimen del condominio en RD) abierta. | 006 | §4, §5 |
| 2026-11-25 | R-ES-302 confirmada por el dueño (REF-DEC-018): base = gastos del último presupuesto ordinario, mínimo redondeado hacia arriba al céntimo. Migración 0009 aplicada en desarrollo con copia previa. | 006 | §5 |
| 2026-11-26 | REF-DEC-019 (gobierno fiscal solo de la plataforma con confirmación de otro administrador; persona física que actúa como negocio = negocio de único dueño; efectivo solo en HS; fuentes de RD = DGII e ICPARD). R-DO-005 verificada con las normas 02-05, 13-07 (REF-DO-041), 07-2009 (REF-DO-040) y 02-2026. | — | §7 |
| 2026-12-06 | Cuota de suscripción de MIJEX con impuesto, nunca recibo (dueño): R-DO-501 (ITBIS 18 %: CT arts. 335.3, 344 y 345 con la Ley 253-12; página ITBIS de la DGII; e-CF tasa 1; la Ley 30-26 no cambia el ITBIS) y R-ES-401 (IVA 21 %: Ley 37/1992 arts. 4, 11, 69 y 90; Canarias, Ceuta, Melilla o extranjero → revisión). REF-ES-010, REF-DO-001, REF-DO-003 y REF-DO-007 ampliadas; la copia consolidada del CT arrastra el 16 % del art. 341 (superado). Tipos `SUBSCRIPTION` publicados en el catálogo de desarrollo; 28 copias oficiales verificadas por sha256 |
| 2026-12-06 | Ley 30-26 leída en su texto oficial (Consultoría Jurídica del Poder Ejecutivo, Gaceta 11247; copia `do/CJPE-Ley-30-26-Gaceta-11247.pdf`, REF-DO-042): su capítulo del ITBIS (arts. 34–39) no toca la tasa ni los servicios exentos (arts. 341, 344, 345); R-DO-501 confirmada (18 %). Nuevo art. 305-2: retención del 15 % a pagos al exterior por software (anotado en R-DO-501). Ley 35-26 (REF-DO-043) deroga su art. 61. Tabla del país de desarrollo corregida (ITBIS 18 %, IVA 21 %) con auditoría |
| 2026-12-09 | Alquiler de vivienda en RD validado en la app de desarrollo (R-DO-401): regla 055 exenta para arrendador persona jurídica e inquilino persona física, y código del documento exento `PROPERTY/DO/CODE/EXEMPT/4` (IndicadorFacturacion 4, REF-DO-036) publicado por un administrador (REF-DEC-020). Las cuotas antiguas de prueba no se recalculan (dueño). |
| 2026-12-10 | Spec 006e (REF-DEC-021): libros de **gestión** de la organización, marcos ES-ORG-GESTION y DO-ORG-GESTION (fondos de terceros y fianzas en el pasivo, R-CORE-022) y `organizationEventFor` (registro 003 → evento, con revisión si falta correspondencia o desglose, R-CORE-023). Sin migración: la 0009 ya lo admite. Property, en una spec propia. |
| 2026-12-12 | R-DO-402 (decisión 9 del dueño): verificada la preparación técnica en Property (33 unitarias y e2e 055b en verde); queda bloqueada solo por la validación de sus semillas y por los `[verificar]` de la persona física empresaria (REF-DEC-010) y del régimen del arrendador. Sin activar ningún porcentaje. |
| 2026-12-12 | HS 041 T10 (decisión 1 del dueño): la retención de servicios solo la decide una regla publicada del catálogo de fiscal-core; sin ella, la liquidación va a revisión manual. La tabla `TaxWithholdingConfig` de HS deja de decidir (queda de referencia). |
| 2026-12-13 | Spec 007a (decisión 4 del dueño, REF-DEC-022): marcos de comunidad 2026.2 (vigentes desde el 2026-12-01) con «Fondos de terceros» (R-CORE-022) y otros ingresos por tipo con el impuesto dado (recargos, zonas comunes, servicios, ventas; `TaxPaid`). Las 2026.1 se conservan: `COMMUNITY_FRAMEWORK_HISTORY`, `communityFrameworkHistory` y `ensureFrameworkHistory`. Sin migración. Property (007b) pendiente de publicar la librería. | 007 | §4 |
| 2026-12-15 | Spec 003 (REF-DEC-023), cambio incompatible en verificación: correcciones atómicas y ámbito organizacional explícito; migración 0010 rechaza datos históricos inconsistentes. No publicar, fusionar ni desplegar sin autorización adicional. | 003 | §4, §5 |
