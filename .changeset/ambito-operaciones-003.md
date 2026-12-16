---
"@sotojosedev/contable-core": minor
---

**Cambio incompatible** (spec 003, REF-DEC-023): el almacén de operaciones exige `transaction(scope, work)` con rollback
y serialización por organización y origen; `current`, `recordReversal`, `trace` y `exportOperationsCsv` reciben la
organización. Migración 0010: clave de versiones por organización y guardas de reversiones y enlaces (rechaza históricos
incoherentes sin modificarlos). Migración de consumidores: pasar la organización autorizada en esas cuatro llamadas.
