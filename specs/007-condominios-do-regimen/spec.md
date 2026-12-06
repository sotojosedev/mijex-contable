# Spec 007 — Régimen jurídico y contable de los condominios en República Dominicana

| Campo | Valor |
|-------|-------|
| Estado | Borrador (2026-11-25). Abierta por decisión Q4 de la spec 006 (REF-DEC-017) |
| Solicitado por | Dueño |
| Países | DO |
| Consumidores | Property |

## 1. Problema
- La spec 006 da a los condominios de RD libros **de gestión** (marco DO-CONDOMINIO-GESTION), sin declarar cumplimiento
  legal, porque no hay fuente oficial autorizada sobre su régimen.
- AGENTS.md §3 solo admite la DGII y el ICPARD en RD. La norma del condominio (régimen de propiedad horizontal en RD) no
  es de ninguno de los dos.

## 2. Objetivo
Determinar con fuentes oficiales:
- qué obligaciones contables y de rendición de cuentas tiene un condominio en RD;
- si es contribuyente (RNC, ITBIS, retenciones del art. 309 CT);
- si sus libros de gestión pueden pasar a ser oficiales, y con qué marco.

## 3. Preguntas abiertas
- **Resuelto (REF-DEC-019):** las fuentes oficiales de RD son solo la DGII y el ICPARD. El régimen del condominio se
  determina con lo que publiquen ellas; la ley de condominios no se usa como fuente.
- [NEEDS CLARIFICATION: tratamiento tributario del condominio ante la DGII: inscripción en el RNC, agente de retención y
  exenciones. Fuente: DGII.]
- [NEEDS CLARIFICATION: ¿aplica la NIIF para las PYMES (ICPARD) a un condominio, o basta una rendición de cuentas a la
  asamblea?]

## 4. Fuera de alcance
- Cualquier activación de libros oficiales o declaración de cumplimiento mientras las preguntas sigan abiertas.

## 5. Investigación en fuentes oficiales (2026-11-26)
- **DGII:** «condominio» no aparece en el Código Tributario consolidado (REF-DO-001), en la Ley 30-26 (REF-DO-002) ni
  en las normas 02-05, 07-2009, 13-07 y 02-2026. Tampoco en las páginas de ITBIS, ISR, RNC, preguntas frecuentes, ayuda
  y en el listado de normas generales consultados el 2026-11-26.
- **ICPARD:** la sección de NIIF solo publica la NIIF completa (2013 y 2020). No hay resolución ni guía sobre
  condominios.
- **Conclusión:** las fuentes autorizadas no dicen si el condominio se inscribe en el RNC, si sus cuotas llevan ITBIS
  o si es agente de retención. Hace falta una **consulta formal a la DGII** (consultas técnicas u Oficina Virtual). Su
  respuesta escrita sería la fuente.
- Mientras tanto, los condominios siguen con los libros de gestión, sin declarar cumplimiento legal (Q4 de la 006), y
  sin tratamiento fiscal automático (AGENTS §7: un tratamiento indeterminado va a revisión).

## 6. Decisión del dueño (2026-12-06, REF-DEC-020)
- Si las fuentes oficiales no regulan el condominio, sus cuotas **no llevan comprobante fiscal**: se documentan con un
  **recibo de pago**. Regla R-DO-208 (catálogo de fiscal-core: emisión `COMUNIDAD` con `NO_FISCAL_DOCUMENT`).
- Se revisa si la DGII responde a la consulta formal o publica norma sobre condominios.
