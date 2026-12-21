---
description: Construye una fase del plan de 30 días de AutoVenta (F1 a F9), con plan, rama, verificación y pull request.
argument-hint: F1 | F2 | ... | F9
---

Construí la fase $ARGUMENTS del plan de 30 días de AutoVenta.

1. Leé `AUTOVENTA.md`, `docs/autoventa/plan-30-dias/README.md`, `docs/autoventa/plan-30-dias/00-contexto.md`, `docs/autoventa/plan-30-dias/01-alcance.md` y el archivo de la fase (`docs/autoventa/plan-30-dias/$ARGUMENTS-*.md`). Si la fase depende de otra que no está mergeada en `main`, frená y avisame.
2. Hacé lo que dice "Revisar antes de construir" en el código real. Si algo del plan choca con lo que encontraste, decilo y proponé el cambio.
3. Revisá "Necesita de Tomás" y `PENDIENTES-TOMAS.md`. Si falta algo que bloquea, pedímelo en una lista y no sigas con esa parte.
4. Entrá en modo plan y presentame: qué vas a reutilizar, qué archivos vas a crear o tocar, las migraciones, los riesgos y cómo vas a verificar cada criterio de aceptación. Esperá mi OK.
5. Con el OK, creá la rama `autoventa/<fase>-<tema>` desde `main` actualizado y construí siguiendo las reglas de `AUTOVENTA.md`: migraciones `99NN` con reversión (verificá con `scripts/checar-colisao-de-migration.sh` que el número esté libre), código en carpetas `autoventa`, nota `.changes/autoventa-*.md`, textos en español con voseo, sin proveedor de IA fijo en código.
6. Verificá según `AUTOVENTA.md` (cambio chico o verificación completa) y comprobá uno por uno los criterios de aceptación. Lo que no se pueda comprobar en local, anotalo.
7. No commitees datos de agencias, conversaciones reales, teléfonos ni claves. El repo es público.
8. Abrí el pull request con: qué se hizo, cómo se verificó cada criterio, costo estimado en el peor escenario y qué tengo que probar yo en el celular. No mergees ni despliegues.
9. Al final, contame en pocas líneas qué quedó, qué falta y cuál es la próxima fase.
