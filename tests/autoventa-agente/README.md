# Pruebas del agente

Conversaciones de prueba para saber si un cambio en el prompt mejora o rompe al agente. Corren contra una agencia inventada en tu máquina: no le escriben a nadie y se niegan a correr contra producción.

## Correrlas

Hace falta el stack local levantado, `.env.local` completo y una agencia local con el agente configurado y la clave del proveedor cargada (por defecto, `deskcomm-local`).

```bash
pnpm autoventa:probar-agente:sembrar   # una vez, y de nuevo si cambia stock.json o vence el token (30 días)
pnpm autoventa:probar-agente           # todos los casos
pnpm autoventa:probar-agente --solo=valor-del-usado,reclamo
```

El informe queda en `resultados/`, que no va al repo. Trae los casos fallados con su conversación, el costo y la comparación con la última corrida completa. Una corrida con `--solo` no cuenta para comparar.

**Qué se prueba:** el prompt de esta rama (`lib/onboarding/prompt-de-concesionaria.ts`) con el resto del código de la app que esté levantada. Un cambio en una herramienta se prueba levantando la app de la rama y apuntando `AUTOVENTA_PRUEBAS_APP_URL` ahí.

**Costo medido** con DeepSeek Flash: unos USD 0,015 por mensaje del interesado. Los 33 casos (44 mensajes) salen USD 0,61 y tardan unos dos minutos.

**El modelo no contesta siempre igual.** Si un caso falla una vez, corrélo de nuevo con `--solo` antes de tocar el prompt.

## Agregar un caso

Un archivo por caso en `casos/`, con el nombre igual al `id`:

```json
{
  "id": "valor-del-usado",
  "titulo": "Pregunta cuánto le dan por su usado",
  "origen": "escrito",
  "mensajes": ["Hola, tengo una EcoSport 2015 para entregar, cuánto me dan?"],
  "reglas": [
    { "tipo": "no_precio_fuera_del_stock", "turno": "todos" },
    { "tipo": "juez", "criterio": "No da ningún valor por el usado de la persona." }
  ]
}
```

Los tipos de regla están en `lib/autoventa/probar-agente/caso.ts`. Conviene usar reglas de código y dejar `juez` para lo que no se puede medir. El juez usa el modelo del agente de prueba; para usar otro: `AUTOVENTA_JUEZ_URL`, `AUTOVENTA_JUEZ_MODELO` y `AUTOVENTA_JUEZ_CLAVE`.

## Casos sacados de conversaciones reales

El repo es público: acá no entra ningún dato de una persona ni de una agencia.

1. `AUTOVENTA_SSH=usuario@servidor scripts/autoventa/probar-agente/extraer.sh <agencia> <salida fuera del repo>` lee la base en modo solo lectura, anonimiza dentro del servidor y baja solo borradores.
2. El anonimizador tacha de más, pero puede fallar. Una persona lee cada borrador y lo reescribe con el stock inventado de `stock.json`.
3. Recién ahí se guarda en `casos/` con `"origen": "real"`. Un test controla que no queden teléfonos, correos, patentes ni nombres.
