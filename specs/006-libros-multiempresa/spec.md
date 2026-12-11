# Spec 006 — Libros por entidad: organizaciones y comunidades (multiempresa)

| Campo | Valor |
|-------|-------|
| Estado | Plan aprobado (2026-11-25). En implementación: [tasks.md](tasks.md) |
| Solicitado por | Dueño (2026-11-24: «al final multiempresa»; Q1 de la spec 001, 2026-11-17) |
| Fecha | 2026-11-24 |
| Países | ES · DO |
| Consumidores | Property (organizaciones, comunidades y propietarios); Home Services, sin cambios |

> Fase 1 del [proceso SDD](../../sdd/README.md). Describe **qué** y **por qué**. Las dudas se marcan
> `[NEEDS CLARIFICATION: …]` y se resuelven en `clarify.md`. No se implementa nada hasta cerrar el clarify.

## 1. Problema y contexto
- El núcleo ya admite entidades de tipo `ORGANIZATION`, `COMMUNITY` y `OWNER` (spec 001, `EntityKind`). Hoy solo tienen
  libros oficiales las entidades `PLATFORM` (MIJEX ES y MIJEX DO).
- Las organizaciones y comunidades tienen hoy un **registro de operaciones** (spec 003): facturas, recibos, cobros y
  pagos trazables y exportables en CSV para su gestoría. No es una contabilidad.
- Hay dos decisiones del dueño que se contradicen:
  - Spec 001, Q1 (2026-11-17): «multiempresa y por país desde el inicio […] también los [libros] de cada organización
    cliente (Property) y de cada comunidad».
  - Spec 003, origen (2026-11-18): «MIJEX no tiene por qué llevar la contabilidad oficial de cada comunidad o empresa
    administradora».
- Cada tipo de entidad tiene obligaciones distintas por país:
  - En ES, una sociedad lleva contabilidad según el Código de Comercio y el PGC; la puede llevar «otra persona
    debidamente autorizada» (CCom art. 25.2).
  - Una comunidad de propietarios no está sujeta al PGC. La LPH le exige presupuesto, cuentas aprobadas por la junta y
    un fondo de reserva de al menos el 10 % (LPH arts. 9.1.f, 14 y 20).
  - En RD, todo contribuyente lleva sus libros (CT art. 50). El condominio no tiene fuente oficial definida en
    AGENTS.md §3.

## 2. Objetivo
Decidir qué tipos de entidad, además de MIJEX, tienen libros en la librería y con qué marco. Después, que esos libros
salgan **automáticamente** del registro de operaciones de la 003, sin duplicar datos, con aislamiento total entre
entidades y sin reglas sin fuente.

## 3. Historias
- **H1** — Como administrador de una comunidad de propietarios en España, quiero el estado de cuentas del ejercicio
  (ingresos, gastos, presupuesto y fondo de reserva), para presentarlo a la junta (LPH art. 14 b).
- **H2** — Como organización cliente (empresa administradora), quiero exportar mis operaciones a mi contabilidad, o
  que MIJEX me lleve el diario, para no teclearlas dos veces. [NEEDS CLARIFICATION: ¿exportación o libros? Q1, Q2]
- **H3** — Como plataforma, quiero que ninguna lectura, escritura ni informe mezcle entidades, para cumplir la
  separación de la 003 (R-CORE-013).
- **H4** — Como propietario, quiero el resumen de mis rentas, gastos y retenciones, para mi declaración.
  [NEEDS CLARIFICATION: ¿entra en esta spec? Q5]

## 4. Criterios de aceptación (provisionales; dependen del clarify)
| ID | Historia | Criterio |
|----|----------|----------|
| CA1 | H3 | **Dado** dos entidades del mismo país, **cuando** se registra o consulta una, **entonces** la otra no se ve ni se modifica (memoria y PostgreSQL). |
| CA2 | H1 | **Dado** una comunidad ES con presupuesto aprobado, **cuando** se pide el estado de cuentas, **entonces** se ven ingresos, gastos, desviación sobre el presupuesto y el saldo del fondo de reserva, con importes exactos. |
| CA3 | H1 | **Dado** un fondo de reserva por debajo del 10 % del último presupuesto ordinario, **cuando** se consulta, **entonces** se avisa (LPH art. 9.1.f), sin bloquear cobros. |
| CA4 | H2 | **Dado** una operación ya registrada en la 003, **cuando** se genera el asiento, **entonces** se enlaza a ese registro y repetirlo es idempotente. |
| CA5 | todas | **Dado** un tipo de entidad o un país sin marco aprobado con fuente, **cuando** se intenta registrar un asiento, **entonces** se rechaza con un error tipado (R-CORE-005). |

## 5. Reglas y referencias
| Regla | Qué dice | Referencia | Nivel / estado |
|-------|----------|------------|----------------|
| R-ES-301 (propuesta) | La comunidad de propietarios rinde un plan de gastos e ingresos y sus cuentas, que aprueba la junta | REF-ES-014, LPH arts. 14 b) y 20.1 | A · pendiente del clarify |
| R-ES-302 (propuesta) | Fondo de reserva de la comunidad: al menos el 10 % del último presupuesto ordinario | REF-ES-014, LPH art. 9.1.f) | A · pendiente del clarify |
| R-ES-303 (propuesta) | La contabilidad del empresario puede llevarla un tercero autorizado, sin quitarle la responsabilidad | REF-ES-015, CCom art. 25.2 | A · pendiente del clarify |
| R-DO-xxx | Marco y libros de la organización y del condominio en RD | REF-DO-001 (CT art. 50); condominio: `[verificar]`, sin fuente autorizada | bloqueada (Q4) |
| R-CORE-013 | Separación por organización | REF-DEC-008 / spec 003 | vigente |

## 6. Casos límite
- La misma organización tiene comunidades en ES y en RD: una entidad por país, nunca libros compartidos.
- Cambio de marco o de plan a mitad de ejercicio: por vigencia, sin reescribir asientos.
- Operaciones de la 003 anteriores a la creación de los libros: [NEEDS CLARIFICATION: ¿se generan hacia atrás? Q6]
- Correcciones: siempre con reversión y asiento nuevo (R-CORE-003).
- Monedas: la de la entidad; sin tipo de cambio en esta spec.

## 7. Requisitos no funcionales
- **Seguridad y datos personales:** propietarios y comuneros son personas físicas; el acceso se acota por entidad y rol.
- **Multi-país por datos:** marcos, planes y reglas como datos versionados; ningún `if` por país ni por tipo de entidad.
- **Inmutabilidad y auditoría:** igual que la 001: solo inserción, con quién, cuándo y por qué.
- **Volumen:** cientos de comunidades por organización; los informes deben ir por lotes y con índices por entidad.

## 8. Fuera de alcance
- Declaraciones fiscales de las organizaciones o comunidades (modelos AEAT, IR-2): las presenta su gestoría.
- Reglas fiscales: viven en fiscal-core (AGENTS.md §7).
- Cierre del ejercicio y cuentas anuales en el Registro Mercantil.

## 9. Preguntas abiertas
Ver [clarify.md](clarify.md): Q1 a Q6.

## 10. Ampliación 006e: libros de gestión de la organización (dueño, 2026-12-10, REF-DEC-021)
- **Origen.** Decisión 8 del «cierre del MVP»: una entidad contable independiente por organización y comunidad, en MIJEX
  Contable y sin motores ni bases nuevos. En la pregunta del 2026-12-10 elegiste **libros de gestión** para la
  organización (la empresa administradora): sustituye a la opción A de Q1 solo para las organizaciones.
- **Qué es.** Cada organización que lo contrate tiene diario, mayor y estados **de gestión**, siempre marcados como no
  oficiales. Su contabilidad oficial sigue siendo de su gestoría (CCom art. 25.2, REF-ES-015).
- **Separación (condición 4 y decisión 4).** Los fondos de terceros (la renta cobrada por cuenta del propietario, las
  fianzas y los fondos de la comunidad) son **pasivo**, nunca ingreso. Solo son ingreso los honorarios, las comisiones
  y la renta de los inmuebles propios de la organización. Los fondos de cada comunidad siguen en la entidad de la
  comunidad.
- **Fuente de los asientos.** El registro de operaciones de la spec 003, según su `nature` y su `kind`. Una operación
  sin clasificar no se contabiliza: queda en una lista de revisión. Los impuestos y las retenciones llegan como importe
  calculado por fiscal-core; aquí solo se registran (AGENTS.md §7).
- **Fuera de alcance:** libros oficiales (PGC o NIIF PYMES), cierre, cuentas anuales y declaraciones, igual que en §8.
