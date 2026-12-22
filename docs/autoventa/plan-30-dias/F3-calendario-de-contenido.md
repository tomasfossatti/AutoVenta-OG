# F3 · Calendario de contenido semanal

## Objetivo

Que cada agencia, y AutoVenta como cliente cero, tenga cada semana un calendario de publicaciones listo para revisar, sin que nadie lo escriba desde cero.

## Revisar antes de construir

- La infraestructura de crons (`app/api/v1/cron/*`, `Dockerfile.scheduler`, `scripts/dev-crons.ts`) y cómo se registra uno nuevo.
- El catálogo de modelos y la elección de proveedor por organización (`lib/ai/`), el presupuesto de IA (`hooks/ai/useAiBudget.ts`) y el registro de uso.
- `lib/autoventa/ficha.ts` (F1).
- Cada uso nuevo de IA se registra como un punto en `lib/ai/pontos/registro.ts`, y cada cron nuevo se agrega en `docker/scheduler/entrypoint.sh`.
- Aprueba Tomás: el estado "aprobada" lo pone él.

## Qué construir

1. Migración `99NN_autoventa_publicaciones` con una tabla por publicación: organización, fecha y hora previstas, formato (reel, post, carrusel, historia), pilar, gancho, guion, copy, indicaciones de grabación (plano, lugar, qué mostrar), unidad del stock relacionada si la hay, estado (borrador, aprobada, programada, publicada, descartada), archivos, comentarios de revisión, quién aprobó y cuándo.
2. Generador en `lib/autoventa/contenido/`: toma la ficha, las unidades nuevas o destacadas del stock, las publicaciones de la semana anterior y, cuando existan, sus resultados. Devuelve las publicaciones de la semana según la frecuencia de la ficha. Usa el modelo configurado para la organización y registra el uso.
3. Cron semanal (domingo a la tarde, hora de Argentina) que genera el borrador de la semana siguiente para cada organización con ficha completa. También se puede disparar a mano desde la pantalla.
4. Pantalla "Contenido": vista de semana con una tarjeta por publicación, edición en el lugar, aprobar, descartar, pedir otra versión con un comentario, y copiar el guion con un toque desde el celular para grabar.

## Fuera de alcance

- Publicar (F4) y editar video (F7).

## Criterios de aceptación

- Con la ficha del cliente cero completa, el botón "Generar semana" crea las publicaciones de la frecuencia configurada en menos de dos minutos.
- Cada publicación tiene gancho, guion, copy e indicaciones de grabación en español rioplatense, con el tono de la ficha.
- Pedir otra versión con un comentario cambia esa publicación y deja las demás igual.
- El costo por agencia por semana queda registrado. Peor escenario estimado y anotado en la nota de cambios.
- Test de aislamiento para la tabla nueva.

## Necesita de Tomás

Los pilares de contenido y la frecuencia de AutoVenta y de la agencia en prueba, y una revisión del tono de los primeros calendarios.
