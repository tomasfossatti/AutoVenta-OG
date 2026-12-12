# AutoVenta

Este repositorio es **AutoVenta**, un fork de [DeskcommCRM](https://github.com/melgarafael/DeskcommCRM) (licencia MIT) adaptado a concesionarias y agencias de autos de Argentina.

**Precedencia:** donde este archivo contradiga a `CLAUDE.md`, `AGENTS.md` o `README.md`, manda este archivo. El resto de la doctrina de Deskcomm sigue vigente: multi-tenancy con RLS, idempotencia, convención de migraciones, tests e invariantes.

## Qué es el producto

CRM con agente de IA para concesionarias. Atiende consultas por WhatsApp, Instagram y Facebook, califica al interesado, consulta el stock, agenda visitas y deriva a un vendedor cuando corresponde.

- Rubro: autos 0 km y usados. Interfaz y mensajes en español, precios en pesos o dólares.
- El nombre es siempre **AutoVenta**. No usar "Tempiax" ni "Deskcomm" en pantallas, textos al cliente ni documentación nueva.

## Qué agrega AutoVenta sobre el original

Cada punto tiene su nota en `.changes/autoventa-*.md`.

- Embudo "Ventas" de ocho etapas: Consulta nueva, Respondida, Calificando, Visita o test drive agendado, Tasación y negociación, Señado, Vendido y Perdido.
- Ficha del vehículo y stock por unidad, con estados disponible, reservado, señado y vendido. El agente consulta el stock antes de responder.
- Usado y tasación del negocio, seña y cierre de la operación.
- Moneda argentina, interfaz en español, marca AutoVenta y modo claro.

## Canales

- **WhatsApp:** por WAHA (QR) o por la API oficial de Meta (`meta_cloud`).
- **Instagram y Facebook:** hoy entran por un intermediario (Zernio). El catálogo declara también una conexión directa con Meta, pero no tiene transporte (ver `lib/channels/social/porta.ts`).
- **IA por canal:** se controla en cada conexión (`components/connections/ChannelAiAccess.tsx`). Objetivo de AutoVenta: WhatsApp atendido por personas, con la IA pausada, e Instagram y Messenger con IA. Verificarlo en la interfaz antes de prometerlo a un cliente.

## Agenda, avisos y recordatorios

- **Invitación de Google Calendar al cliente:** el original ya la manda. `participantesDoAgendamento` (`lib/agenda/google/evento.ts`) suma el email de la ficha del contacto, con pedido de confirmación, y el evento nuevo sale con ese invitado. Dos límites, los dos del original y sin cambios en AutoVenta:
  - La IA no escribe el email en la ficha: lo propone (`crm_propose_contact_field`) y una persona lo aprueba. `guest_email` de `crm_book_appointment` solo acepta emails del equipo.
  - Si el email se aprueba después de agendar, la invitación sale con la próxima modificación del turno (`comConviteDaFicha`, `lib/agenda/google/sync-model.ts`). Es una decisión del original para no mandar invitaciones en masa al actualizar.
- **Recordatorio al cliente:** lo manda el cron `agenda-reminder` como envío del sistema, sin pasar por el acceso de IA del canal, así que la IA pausada en WhatsApp no lo frena (leído en el código, falta probarlo con un turno real). Lo frenan la ventana de 24 horas del canal social y el horario de envío.
- **Payload crudo de los canales:** cada webhook de Zernio queda en `webhook_events_log`. Es donde se verifica qué manda Zernio (por ejemplo, el `referral` de un anuncio).

## Pendientes

- **Ventana de 7 días en Messenger por anuncio.** Condicionado a una prueba: un mensaje real desde un anuncio de Click-to-Messenger y una consulta a `webhook_events_log` que muestre el `referral`. Hoy el parser social (`lib/channels/social/parser.ts`) no lo lee y la ventana es siempre de 24 horas (`lib/agent-engine/guardrails/messaging-window.ts`). Diseño acordado: guardar el origen en la metadata de la conversación, derivar el ancho de la ventana (24 horas o 7 días) y no reintentar si Meta rechaza con código 10, subcódigo 2534022.
- **Sincronización con el original.** Proteger `main` (hoy sin protección), primera sincronización v1.121.0 → v1.146.0 en `sync/upstream-v1.146.0`, supervisada, y después una tarea semanal que fusione sola solo lo que no trae migraciones ni toca archivos modificados por AutoVenta.
- **Botón en el primer mensaje privado después de un comentario de Instagram.** El código no manda botones por Zernio; falta ver si Zernio lo permite.
- **Invitación de Calendar al aprobar el email.** Que aprobar el email propuesto por la IA dispare la invitación de los turnos futuros de ese contacto. Toca la sincronización del original; no está hecho.
- **Fuera de alcance por ahora:** conexión directa con Meta, app de Meta por concesionaria, Chatwoot, etiqueta Human Agent para vendedores, respuesta privada a comentarios y mensajes de Marketplace.

## Reglas que cambian respecto de CLAUDE.md

1. **Costos.** Stack barato: Claude Code con la suscripción, DeepSeek por API cuando haga falta un modelo, la Mac como servidor, Vercel y Supabase en plan gratuito. No proponer servicios pagos ni gastos grandes, y estimar siempre el peor escenario.
2. **Modelo de IA.** `CLAUDE.md` describe Vercel AI Gateway con Anthropic como proveedor principal. En AutoVenta el modelo y el proveedor se eligen desde la interfaz de IA, y DeepSeek está en el catálogo (migración `0342_catalogo_deepseek`). No dejar Anthropic fijo en código nuevo.
3. **Canales.** Donde `CLAUDE.md` dice que WhatsApp es el canal primario o único, en AutoVenta también cuentan Instagram y Facebook.
4. **Pensado para una agencia chica:** las pantallas y los textos no deben exigir conocimientos técnicos al dueño ni al vendedor.

## Cómo se trabaja en el fork

Para que traer cambios del original cueste poco:

- **Migraciones propias** con prefijo `99NN`, en `supabase/migrations/…_99NN_autoventa_*.sql`, y su reversión en `supabase/fork/revertir/99NN_*.sql`.
- **Código nuevo en carpetas propias:** `lib/autoventa/`, `hooks/autoventa/`, `lib/i18n/autoventa-*.ts` y tests `autoventa-*`.
- **Evitar editar archivos del original.** Si es inevitable, el cambio es mínimo y se revisa en cada sincronización. La lista actual sale de:
  `git diff --name-only --diff-filter=M v1.121.0 HEAD`
- **Cada cambio de producto** lleva una nota `.changes/autoventa-<tema>.md`.

## Sincronización con el original

- Remote `upstream`: `https://github.com/melgarafael/DeskcommCRM.git`.
- Base del fork: versión **v1.121.0** (20/11/2026). El original estaba en v1.146.0 el 12/12/2026.
- Propuesta, pendiente de decisión: traer cambios por **versión** y no por commit, en una rama `sync/upstream-vX.Y.Z`, con CI en verde y copia de seguridad de la base antes de aplicar las migraciones nuevas.
