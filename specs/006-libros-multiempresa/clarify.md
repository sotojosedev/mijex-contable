# Clarify 006 — Libros por entidad: organizaciones y comunidades

| Campo | Valor |
|-------|-------|
| Estado | Abierto |
| Spec | [spec.md](spec.md) |
| Fecha | 2026-11-24 |

> Fase 2 del [proceso SDD](../../sdd/README.md). Las stop conditions (AGENTS.md §4) las responde solo el dueño.
> Puerta de salida: ninguna pregunta en estado *Abierta*.

## Resumen
| ID | Pregunta | Stop condition | Estado | Decisión |
|----|----------|----------------|--------|----------|
| Q1 | ¿Libros oficiales de terceros o solo registro y exportación? | Sí: contradicción entre decisiones y arquitectura | Abierta | — |
| Q2 | Organización (empresa administradora) en ES: ¿qué marco? | Sí: regla contable | Abierta | — |
| Q3 | Comunidad de propietarios en ES: ¿qué «contabilidad»? | Sí: regla contable | Abierta | — |
| Q4 | RD: organización y condominio, ¿con qué fuentes? | Sí: país sin fuente definida | Abierta | — |
| Q5 | ¿Libros del propietario? | Sí: alcance | Abierta | — |
| Q6 | ¿Generar asientos de operaciones anteriores? | Sí: datos contables | Abierta | — |

---

## Q1 · ¿MIJEX lleva libros de terceros o solo su registro de operaciones?

**Contexto.** En la spec 001, Q1 (2026-11-17), dijiste «multiempresa […] también los de cada organización cliente y de
cada comunidad». En la spec 003 (2026-11-18), dijiste «MIJEX no tiene por qué llevar la contabilidad oficial de cada
comunidad o empresa administradora». Hoy existe el registro de la 003 y no existen libros de terceros.

**Fuentes.**
- CCom art. 25.2 (REF-ES-015, A): la contabilidad puede llevarla «otra persona debidamente autorizada, sin perjuicio de
  la responsabilidad» del empresario.
- LPH arts. 14 b) y 20.1 (REF-ES-014, A): cuentas de la comunidad aprobadas por la junta; el administrador cobra, paga y
  custodia la documentación.

**Alternativas.**
| Opción | Descripción | Pros | Contras / riesgo |
|--------|-------------|------|------------------|
| A | Solo el registro de la 003 y su exportación (CSV o formato de la gestoría) | Coherente con la 003; sin responsabilidad contable sobre terceros | No cubre H1 (el estado de cuentas de la comunidad) |
| B | Libros de **gestión** por entidad (diario y mayor con un plan propio de la entidad), declarados como no oficiales | Cubre H1 y H2; reutiliza el motor | Hay que dejar claro, en la interfaz y en el contrato, que no son los libros oficiales |
| C | Libros **oficiales** por entidad (PGC en ES, NIIF PYMES en RD) | Contabilidad completa | Responsabilidad profesional, cierres y cuentas anuales: fuera del producto actual |

**Recomendación.** **B** para las comunidades (es lo que pide la LPH) y **A** para las organizaciones, con C como
posible spec futura. Así se respetan las dos decisiones: no hay «contabilidad oficial», pero sí cuentas de la comunidad.

**Decisión.** _Pendiente_

## Q2 · Organización (empresa administradora) en España
**Contexto.** Si en Q1 eliges B o C, hay que fijar el marco. En ES, la sociedad usa el PGC o el PGC PYMES
(REF-ES-004/005), y el plan de MIJEX ya está cargado (ES-PGC-PYMES).
**Alternativas.** A: reutilizar ES-PGC-PYMES con cuentas propias de administración de fincas; B: solo exportación.
**Recomendación.** Depende de Q1; con la recomendación de Q1, B.
**Decisión.** _Pendiente_

## Q3 · Comunidad de propietarios en España
**Contexto.** La comunidad no está sujeta al PGC. La LPH pide plan de gastos e ingresos, cuentas aprobadas y fondo de
reserva ≥ 10 % del último presupuesto ordinario (art. 9.1.f). Las comunidades también retienen IRPF cuando pagan rentas
sujetas (RIRPF art. 76.1 a, REF-ES-009), lo que enlaza con la ficha `alquiler-004` de fiscal-core.
**Fuentes.** REF-ES-014 (A). No hay un plan de cuentas oficial para comunidades en el BOE ni en el ICAC: `[verificar]`
si quieres usar uno publicado por un colegio profesional (no es fuente autorizada por AGENTS.md §3).
**Alternativas.**
- A: marco «LPH» propio con cuentas por partidas del presupuesto (cuotas, derramas, gastos por naturaleza, fondo de
  reserva), en caja o devengo [NEEDS CLARIFICATION];
- B: plan basado en el PGC PYMES, simplificado.
**Recomendación.** A en caja: es lo que aprueba la junta. Sin plan oficial, el plan sería de MIJEX y lo revisaría el
dueño (como el plan de RD, REF-DEC-006).
**Decisión.** _Pendiente_

## Q4 · República Dominicana: organización y condominio
**Contexto.** El CT art. 50 (REF-DO-001, A) obliga a todo contribuyente a llevar libros. Para el condominio no hay
fuente autorizada: la norma aplicable no es de la DGII ni del ICPARD (AGENTS.md §3).
**Alternativas.** A: RD solo con exportación (opción A de Q1) hasta que definas las fuentes del condominio; B: ampliar
las fuentes autorizadas de RD (indica cuáles).
**Recomendación.** A.
**Decisión.** _Pendiente_

## Q5 · Propietario (`OWNER`)
**Contexto.** El propietario es una persona física: sus rentas, gastos y retenciones le sirven para su declaración, pero
no lleva contabilidad mercantil.
**Alternativas.** A: fuera de esta spec (informe en Property); B: entidad con libros de gestión.
**Recomendación.** A.
**Decisión.** _Pendiente_

## Q6 · Operaciones anteriores
**Contexto.** Las operaciones de la 003 ya registradas no tienen asiento.
**Alternativas.** A: los libros empiezan en una fecha de alta, sin asientos anteriores (con saldo de apertura manual);
B: generarlos hacia atrás desde el registro, de forma idempotente.
**Recomendación.** A, con saldo de apertura aprobado por la junta (comunidad) o la organización.
**Decisión.** _Pendiente_
