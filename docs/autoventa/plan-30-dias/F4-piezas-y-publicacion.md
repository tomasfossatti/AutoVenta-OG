# F4 · Piezas automáticas y publicación en Instagram

## Objetivo

Que cada unidad nueva del stock genere sola su post y su historia con la marca de la agencia, y que lo aprobado en el calendario se publique en Instagram sin pasar por el celular de nadie.

## Revisar antes de construir

- `lib/channels/zernio/` y `lib/channels/social/`: cómo se guarda la credencial (por instalación o por sesión cifrada) y qué cuentas tiene conectadas cada organización. Revisado el 21/12: hoy solo hay mensajes, no hay nada de publicación. La publicación es nueva y se arma sobre `lib/channels/social/client.ts`.
- Antes de sumar el evento `post.failed`, arreglar el webhook de Zernio que falla con `webhook_events_log_provider_check`: el valor de `provider` que usa no está en el CHECK.
- La documentación de publicación de Zernio: `POST /v1/posts` con `platform: "instagram"`, `mediaItems` con URL pública, `scheduledFor`, y el webhook de fallas (`post.failed`). Fuente: `https://docs.zernio.com/platforms/instagram` y `https://zernio.com/llms.txt`.
- Cómo el repo ya genera imágenes en el servidor (`lib/branding/`, `app/icon.tsx`) para reutilizar la misma técnica.
- Dónde cambia el estado o se crea una unidad en `catalog_products` y `catalog_vehicle_details`, para disparar la pieza desde `event_log` y no desde un trigger con HTTP.

## Qué construir

1. Plantillas de pieza en `lib/autoventa/piezas/`: post 1080×1350 e historia 1080×1920, con foto de la unidad, modelo, año, kilómetros, precio si la ficha lo permite, logo y colores de la ficha. Dos o tres variantes por formato.
2. Cuando una unidad pasa a disponible por primera vez, se crea una publicación en borrador en el calendario (F3) con la pieza y un copy generado.
3. Publicación: al aprobar una publicación con fecha, se programa en Zernio. El estado vuelve por webhook o consulta (programada, publicada, falló) y se ve en la tarjeta. Un fallo genera un aviso en la Central de avisos.
4. Opcional, si Zernio lo resuelve dentro del plan contratado: respuesta automática a comentarios con una palabra clave que manda un mensaje directo, y ese mensaje entra al Inbox donde responde el agente.

## Fuera de alcance

- Publicar sin aprobación humana.
- Diseñar plantillas a mano en una herramienta externa.

## Criterios de aceptación

- Cargar una unidad de prueba como disponible crea su borrador con la pieza en menos de un minuto.
- Las piezas respetan los colores y el logo de la ficha y se leen bien en el celular.
- Una publicación aprobada aparece programada en Zernio y, en una cuenta de prueba, se publica en la fecha indicada.
- Ninguna publicación sale sin estado "aprobada".
- Costo de Zernio por agencia calculado para el peor escenario y anotado en la nota de cambios.

## Necesita de Tomás

Clave de API de Zernio con permiso de publicación, y las cuentas de Instagram (Business o Creator) de AutoVenta y de la agencia en prueba conectadas en Zernio por sus dueños.
