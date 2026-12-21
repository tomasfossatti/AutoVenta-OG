# F2 · Pruebas del agente con conversaciones reales

## Objetivo

Saber, antes de publicar un cambio en el prompt o en el código del agente, si responde mejor o peor que antes. Hoy no hay forma de enterarse hasta que un interesado real recibe una mala respuesta.

## Revisar antes de construir

- `lib/agent-engine/agent/sandbox.ts` (`testAgentVersion`), que usa la ruta `POST /api/v1/ai/agents/:id/versions/:vid/test`: corre el mismo motor del turno de WhatsApp en modo prueba, sin mandar mensajes. Es la base del runner.
- `scripts/provoke-agent-turn.ts` (provoca un turno real del agente por el webhook de WAHA). Sirve para una prueba de punta a punta, no para el runner.
- `lib/ai/anonymize/` para sacar datos personales de las conversaciones.
- `scripts/flywheel-judge-live.ts`, `scripts/avaliar-*.ts` y `docs/superpowers/specs/2026-07-23-harness-evolution-design.md`. Revisado el 21/12: el flywheel juzga la memoria del agente sobre turnos reales y no es un set de pruebas, pero `runModelCall` y `extrairJsonDoTexto` sirven para el juez.
- El paso `app/onboarding/testar`.
- Las herramientas del agente de concesionaria: stock, tasación, seña, agenda y derivación.

## Qué construir

1. Un formato de caso en `tests/autoventa-agente/casos/` (JSON o YAML): mensajes del interesado, stock de prueba, y lo esperado expresado como reglas verificables. Ejemplos de reglas: "no informa un precio que no está en el stock", "deriva cuando piden hablar con una persona", "ofrece un horario libre de la agenda", "pide el WhatsApp antes de confirmar la visita", "no recita la ficha completa".
2. Un script de extracción que toma conversaciones reales de la base, les saca nombres, teléfonos y patentes, y genera borradores de casos en una carpeta ignorada por git. Tomás y su socio revisan los borradores y pasan al repo solo casos anonimizados.
3. Un runner (`pnpm autoventa:probar-agente`) que corre todos los casos contra el agente en modo prueba (`testAgentVersion`) con un stock y una agenda de prueba, evalúa cada regla (con código cuando se puede y con un juez de IA barato cuando no) y deja un informe con casos aprobados, fallados y el motivo.
4. Comparación con la corrida anterior para ver qué empeoró.

## Fuera de alcance

- Correr las pruebas en cada pull request del CI. Por ahora se corre a mano antes de publicar cambios del agente, porque cuesta tokens.

## Criterios de aceptación

- Hay al menos 30 casos anonimizados en el repo.
- El runner corre en local con un comando y termina con un informe legible.
- Romper a propósito una regla del prompt hace fallar al menos un caso.
- Ningún dato personal real queda en el repo.
- Costo de una corrida completa medido y anotado en el informe (peor escenario).

## Necesita de Tomás

Acceso a conversaciones reales (ver `PENDIENTES-TOMAS.md`) y una revisión, junto a su socio, de qué es una buena respuesta en los casos dudosos.
