# F9 · Tablero por agencia y prueba real

## Objetivo

Tener un número por agencia que sirva para cobrar y para venderle a la siguiente, y comprobar con un alta real que el producto quedó estandarizado.

## Revisar antes de construir

- Las métricas que ya existen (`hooks/metrics/*`: canal, embudo, previsión, atendentes) y el panel de métricas actual. Lo más probable es que el tablero se arme con piezas existentes.
- El embudo Ventas (Consulta nueva → Vendido) y las tablas de seña y cierre.

## Qué construir

1. Tablero "Resultados" por organización y por mes: conversaciones por canal, interesados calificados, visitas agendadas y cumplidas, señas, ventas y, si la pauta está conectada, costo por visita y por venta.
2. Exportación en PDF o imagen para mandarle al dueño a fin de mes.
3. Prueba real: Tomás da de alta una agencia (real o de prueba completa) con el recorrido de F6, sin ayuda de Claude Code, y se anota cuánto tardó, qué se trabó y qué tuvo que hacer a mano.
4. Revisión del día 30: lista de lo que ninguna agencia usó en el mes, para sacarlo del producto o dejarlo en pausa.

## Criterios de aceptación

- El tablero muestra los números de una agencia en prueba y coinciden con lo que se ve en el Inbox y en el embudo.
- La prueba real cumple las tres condiciones del README o deja escrito qué falta para cumplirlas.

## Necesita de Tomás

Hacer él mismo el alta de prueba y anotar el tiempo.
