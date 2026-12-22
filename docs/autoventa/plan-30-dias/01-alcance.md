# Alcance

Tomás confirmó esta lista el 21/12/2026. Lo que no está en "Entra" no se construye en estos 30 días.

## Entra

- Visitas agendadas por el agente en la agenda propia de AutoVenta, con recordatorio 30 minutos antes (F0).
- Ficha de cliente (F1).
- Pruebas del agente con conversaciones reales (F2).
- Calendario de contenido semanal con aprobación (F3).
- Pieza automática por unidad nueva del stock y publicación en Instagram con aprobación (F4).
- Respuesta automática a comentarios de Instagram con derivación al mensaje directo, si Zernio la resuelve sin costo extra (F4, opcional).
- Catálogo web público de cada agencia desde su stock (F5).
- Alta unificada en un formulario (F6).
- Edición de reels en la Mac con la marca de cada agencia (F7).
- Reporte de pauta tres veces por semana, solo lectura y recomendaciones (F8).
- Tablero por agencia: conversaciones, visitas, señas y ventas (F9).

## Por ahora no

- App de voz para usar el celular mientras se maneja.
- Marca personal del dueño de la agencia.
- Optimizador de la bio de Instagram a partir de una captura.
- Videos generados y publicados sin intervención humana.
- Evento con dueños de agencias.
- Cualquier cambio automático en campañas de Meta. El reporte de pauta recomienda y una persona decide.
- Agendar u ofrecer test drives desde el sistema. Si surge, el vendedor lo propone en el momento.

## Cambios respecto del plan conversado en el chat

El plan original se armó antes de revisar el repo. Estas tres cosas cambian:

1. **No hay un VPS por agencia.** Producción es una sola VPS multi-tenant. El "script de alta de VPS" se reemplaza por el alta de la organización y la conexión de sus canales (F6).
2. **La lectura de métricas de Meta ya existe** (`lib/plataformas-de-anuncio/meta/`). F8 se apoya en eso y no conecta nada nuevo.
3. **Zernio también publica.** Además de los mensajes, su API programa posts, historias y reels, y maneja comentarios. F4 usa la misma integración que ya está en `lib/channels/zernio/`.

## Decisiones tomadas (21/12/2026)

- El contenido de cada agencia lo aprueba Tomás antes de publicarse.
- El catálogo web vive en el dominio de AutoVenta: `autoventacrm.com/c/<agencia>`, sin costo.
- El repo pasa a privado. Antes de cambiarlo hay que resolver dos costos de GitHub (ver `PENDIENTES-TOMAS.md`).
- El agente agenda visitas en la agenda propia de AutoVenta y media hora antes le manda al interesado un mensaje suave (F0). Los test drives quedan afuera.
