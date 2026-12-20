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

## Reglas que cambian respecto de CLAUDE.md

1. **Costos.** Stack barato: producción multi-tenant en una sola VPS Hostinger KVM 4 (`autoventacrm.com`, Ubuntu 24.04 `amd64`, 16 GB RAM, con Supabase self-hosted adentro), DeepSeek (`deepseek-flash`) por API para el agente y OpenAI/Google solo para audios/embeddings/visión, Resend en plan gratuito para correos. No proponer servicios pagos innecesarios ni gastos grandes, y estimar siempre el peor escenario.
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
