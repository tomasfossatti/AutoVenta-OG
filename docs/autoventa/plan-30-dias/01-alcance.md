# Alcance

Tomás confirma esta lista antes de F1. Lo que no está en "Entra" no se construye en estos 30 días.

## Entra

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

## Cambios respecto del plan conversado en el chat

El plan original se armó antes de revisar el repo. Estas tres cosas cambian:

1. **No hay un VPS por agencia.** Producción es una sola VPS multi-tenant. El "script de alta de VPS" se reemplaza por el alta de la organización y la conexión de sus canales (F6).
2. **La lectura de métricas de Meta ya existe** (`lib/plataformas-de-anuncio/meta/`). F8 se apoya en eso y no conecta nada nuevo.
3. **Zernio también publica.** Además de los mensajes, su API programa posts, historias y reels, y maneja comentarios. F4 usa la misma integración que ya está en `lib/channels/zernio/`.

## Decisiones abiertas

- ¿Quién aprueba el contenido de cada agencia antes de publicarse: el equipo de AutoVenta, la agencia, o los dos? Por defecto, el equipo de AutoVenta.
- ¿El catálogo web vive en `autoventacrm.com/c/<agencia>` o en un dominio propio de cada agencia? Por defecto, la primera opción, sin costo.
- ¿El repo sigue siendo público? Es un fork MIT y puede pasar a privado sin problema.
