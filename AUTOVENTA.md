# AutoVenta

Este repositorio es **AutoVenta**, un fork de [DeskcommCRM](https://github.com/melgarafael/DeskcommCRM) (licencia MIT) adaptado a concesionarias y agencias de autos de Argentina.

**Precedencia:** donde este archivo contradiga a `CLAUDE.md`, `AGENTS.md` o `README.md`, manda este archivo. El resto de la doctrina de Deskcomm sigue vigente: multi-tenancy con RLS, idempotencia, convención de migraciones, tests e invariantes.

## Qué es el producto

CRM con agente de IA para concesionarias. Atiende consultas por WhatsApp, Instagram y Facebook, califica al interesado, consulta el stock, agenda visitas y deriva a un vendedor cuando corresponde.

- Rubro: autos 0 km y usados. Interfaz y mensajes en español, precios en pesos o dólares.
- El nombre es siempre **AutoVenta**. No usar "Tempiax" ni "Deskcomm" en pantallas, textos al cliente ni documentación nueva.

## Qué agrega AutoVenta sobre el original

Cada punto tiene su nota en `.changes/autoventa-*.md`.

- Embudo "Ventas" de ocho etapas: Consulta nueva, Respondida, Calificando, Visita agendada, Tasación y negociación, Señado, Vendido y Perdido.
- Ficha del vehículo y stock por unidad, con estados disponible, reservado, señado y vendido. El agente consulta el stock antes de responder.
- Usado y tasación del negocio, seña y cierre de la operación.
- Catálogo web público de la agencia (`/catalogo/<slug>`), con las unidades disponibles y botón de WhatsApp. Se publica desde la tarjeta "Catálogo web" de la pantalla de Catálogo y nace apagado. Con `AUTOVENTA_CATALOGO_DOMINIO` en el `.env` y un registro DNS `*` al servidor, atiende en `<slug>.autoventacrm.com` y el link anterior redirige (`lib/autoventa/dominio-do-catalogo.ts`).
- Carga de una unidad desde sus fotos: en la pantalla de Catálogo, la IA propone la ficha a partir de hasta cinco fotos y el texto del mensaje, y la persona la revisa antes de crearla. Necesita un modelo que lea imágenes, elegido en IA › Proveedores › "Leer las fotos de un auto"; DeepSeek no las lee.
- Fotos del stock desde un grupo de WhatsApp: con el grupo vinculado en Conexiones y elegido en la tarjeta de carga, las fotos que llegan aparecen agrupadas por auto, listas para la misma lectura y revisión. Tablas propias en la migración 9911.
- Novedades del stock desde el mismo grupo: cuando alguien escribe que un auto se vendió, se reservó, volvió al stock o cambió de precio, la tarjeta de carga lo muestra con la unidad propuesta (la de la foto a la que responde el mensaje, o la que nombra) y el gerente aplica o ignora. Reglas fijas, sin IA (`lib/autoventa/novedades-de-stock.ts`); decisiones en la migración 9912.
- Datos de la visita en la operación: auto de interés y forma de pago (migración 9906), que el agente completa con lo que dice el cliente.
- Aviso de agendamiento con el auto de interés, la forma de pago y el usado, armado en `lib/autoventa/aviso-de-visita.ts`.
- Visita a la agencia (migración 9908): el agente agenda la visita en la agenda propia y al interesado le llega un recordatorio suave media hora antes. Sin test drives.
- Ficha de la agencia (Configuración › Ficha de la agencia, migración 9909): marca, negocio, canales, contenido y pauta en un solo lugar, con lo que falta para cada parte. Se lee solo con `leerFicha` (`lib/autoventa/ficha.ts`); logo y color principal siguen en Marca.
- Pruebas del agente (`pnpm autoventa:probar-agente`): corre conversaciones de prueba contra el prompt de la rama, con reglas, costo y comparación con la corrida anterior. Solo en local. Cómo se usa: `tests/autoventa-agente/README.md`.
- Contenido (CRM › Contenido, migración 9913): el calendario semanal de publicaciones. La IA lo escribe con la ficha y el stock (`lib/autoventa/contenido/`), el domingo a la tarde o con un botón; gerente edita y pide otra versión, y solo un administrador aprueba (lo exige un gatillo de la base). Está en el menú del celular para gerente y administrador. Todavía no publica: eso es F4.
- Marca de la agencia (paso "Tu marca" del alta y Catálogo › Logo, colores y datos): el logo da los tres colores del catálogo web, leídos en el navegador (`lib/autoventa/colores-del-logo.ts`). Se guarda todo junto por `lib/autoventa/marca.ts`, sin copia nueva: el nombre en la organización, el color principal en Marca y el resto en la ficha.
- Precio total o entrega por unidad (migración 9914): lo dicen la página pública, el agente y el contenido semanal.
- Piezas y publicación (CRM › Contenido, migración 9919): cada unidad que queda disponible por primera vez y tiene foto hace su post y su historia en borrador (`lib/autoventa/piezas/`), y lo aprobado se publica en Instagram si un administrador lo prendió. El cron es `autoventa-publicaciones`, y la conexión con el proveedor, `lib/channels/social/autoventa-publicaciones.ts` (API v2; el original usa la v1 solo para mensajes). El precio se muestra según la opción del catálogo web, y si el monto cargado es la entrega (migración 9914) la pieza y el texto lo dicen.
- Marketplace (CRM › Marketplace, migración 9918): arma desde el stock los datos, el texto y la portada de cada unidad para publicarla a mano en Facebook, los baja en un ZIP y registra perfil, estado y link (`lib/autoventa/marketplace/`). La descripción sale de una plantilla y la portada se dibuja por código, sin IA ni costo. Una unidad publicada que se vende o se reserva pasa a "Para dar de baja". Se usa en la computadora y desde el rol vendedor. No publica sola: la publicación asistida con Claude es la fase 2.
- Control de kilómetros: antes de enviar, el sistema compara los km que escribe la IA con la ficha del stock y frena el mensaje que no coincide (`lib/autoventa/kilometros-del-stock.ts`).
- Cotizador de cuotas de prendario (`lib/autoventa/cotizador/`, migración 9915): el agente cotiza una unidad del stock y manda el mensaje que arma el código. Cada cotización queda guardada por negocio, y antes de enviar se frena cualquier cuota que no salga de una cotización de ese cliente de las últimas 48 horas, y cualquier tasa (`lib/autoventa/cuotas-cotizadas.ts`). El código del modelo en la financiera queda en la unidad y deja de valer solo si cambian sus datos (`cotizador/codia.ts`). Hoy solo existe la fuente simulada, que funciona únicamente en local.
- Precalificación del prendario (`lib/autoventa/precalificacion/`, migración 9916): el agente manda un texto fijo de consentimiento, el código lee la autorización y el DNI en los mensajes del cliente y deja un pedido pendiente con aviso en la Central y en el celular. Un vendedor hace la consulta en la web de la financiera y carga el resultado en la sección "Financiación" del negocio; el cliente recibe una plantilla fija, salvo en "No aprobada", que no manda nada. El DNI no se copia: la solicitud apunta al mensaje donde el cliente lo escribió. El punto para automatizar la consulta es `aplicarCambio` (`precalificacion/resolver.ts`).
- Conexión de cada agencia con Decreditos (`lib/autoventa/financiera.ts`, migración 9917): el administrador carga usuario y contraseña en Configuración › Financiera y quedan cifrados con `AI_CRED_AES_KEY`. Se prende con dos llaves: `AUTOVENTA_COTIZADOR=decreditos` en la instalación, recién con el permiso de Decreditos, y el interruptor de cada agencia. `cotizador/conexion-decreditos.ts` hace los pedidos observados, con 20 segundos de límite y sin reintentos; faltan capturar el inicio de sesión, `politica-aprobacion` y los usados (`docs/autoventa/decreditos-que-falta.md`), y hasta entonces responde con error antes de salir a la red. Toda falla pasa al vendedor sin números y deja un aviso en la Central.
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
- **Enganches en archivos del original** que hay que revisar en cada sincronización:
  - `lib/agenda/texto-do-aviso-de-agendamento.ts`: campo opcional `extra` en `AvisoDeAgendamento` y una línea que lo agrega antes del origen.
  - `lib/agenda/aviso-de-agendamento.ts`: método opcional `bloqueDeLaVisita` en `AvisoDeAgendamentoDb`, su implementación (delegada a `lib/autoventa/aviso-de-visita.ts`) y el `extra` en la llamada que arma el aviso.
  - `tests/invariants/agenda-nasce-com-o-que-marcar.test.ts`: la organización nueva nace con 4 tipos de cita (los 3 del original más la visita de la migración 9908), no 3.
  - Orden de la Cola del inbox (`lib/autoventa/orden-de-la-cola.ts`): parámetro opcional `orden` en `listConversationsQuerySchema` (`lib/schemas/messaging.ts`), su lectura en `app/api/v1/conversations/route.ts`, la dirección invertida en `app/api/v1/conversations/_handler.ts` cuando llega `orden=reciente`, el `qs.set("orden", "reciente")` de la Cola en `hooks/inbox/useConversationsRealtime.ts` y la insignia "Nº" quitada de `components/inbox/ConversationListItem.tsx` (y su aserción en `tests/e2e/queue-assign.spec.ts`).
  - Subdominio del catálogo web: el desvío `caminhoInterno` en `proxy.ts`, `AUTOVENTA_CATALOGO_DOMINIO` en `lib/env.ts` y `.env.example`, la entrada `/api/v1/autoventa/catalogo-web/dominio` en `lib/auth/public-paths.ts`, y en `Caddyfile` y `Caddyfile.single-server` el `on_demand_tls` del bloque global y el sitio `https://`.
  - `lib/navigation/catalogo.ts`: la entrada "Ficha da agência" en Configuración › Sua empresa (migración 9909).
  - `lib/i18n/dicionario.ts`: suma `TEXTOS_AUTOVENTA_FICHA`.
  - `lib/audit/actions.ts`: la acción `autoventa_ficha.updated`.
  - Kilómetros del stock (`lib/autoventa/kilometros-del-stock.ts`): el control `kilometrosDelStockGate` en `lib/agent-engine/guardrails/before-send.ts` (contexto, lectura antes del lock, lugar en la cadena y versión), su contexto en `lib/agent-engine/agent/preview.ts`, su fila en `lib/ai/guardrails/lista-de-conferencia.ts` y en `lib/ai/agents/avaliar-resposta-de-teste.ts`, su entrada en `LEITORES_DA_DESCRICAO` de `lib/messaging/media/leitura-adiada.ts`, y la forma de la cadena en `tests/unit/before-send-chain-shape.test.ts` y `tests/unit/painel-de-seguranca.test.tsx`. Si el original suma un control, la versión de la cadena se renumera.
  - Cuotas cotizadas (`lib/autoventa/cuotas-cotizadas.ts`): el control `cuotasCotizadasGate` (cuotas, la línea de la aprobación y el texto fijo con que se pide el DNI), en los mismos lugares que el de kilómetros y a continuación de él (versión 16 de la cadena, que también miran `tests/unit/before-send-chain-shape.test.ts` y `tests/unit/afirmacao-de-fato-no-envio.test.ts`). En `lib/agent-engine/agent/preview.ts` se lee en el momento del envío, con `TurnPreview.leerCuotas`. Los textos fijos del cotizador no cuentan como plantilla repetida: `esTextoDelCotizador` desarma `spinning` para ese envío en los dos archivos, igual que el aviso de escalación.
  - Herramientas `autoventa_cotizar_cuotas` y `autoventa_precalificar`: su entrada en `lib/mcp/tools/index.ts`, `lib/ai/runtime/escopo-das-escritas.ts`, `lib/leads/escopo-de-funil.ts`, `tests/unit/capacidade-alcancavel-pelo-agente.test.ts` y `tests/unit/peso-das-ferramentas.test.ts`; `AUTOVENTA_COTIZADOR` en `lib/env.ts` y `.env.example`; `autoventa_cotizaciones`, `autoventa_precalificaciones` y `autoventa_financieras` en `PROVA_PROPRIA`.
  - Agente de una agencia nueva: `lib/onboarding/prompt-de-concesionaria.ts` tiene dos versiones de la parte de financiación (`SIN_COTIZADOR` y `CON_COTIZADOR`), `app/actions/onboarding/createDefaultAgent.ts` elige según `modoDelCotizador()`, y `lib/ai/agents/capacidades-padrao.ts` suma las dos herramientas solo con el cotizador prendido. Los agentes que ya existen se cambian a mano (`docs/autoventa/decreditos-que-falta.md`).
  - Precalificación: la sección `financiacion` en `components/kanban/LeadDossier.tsx` y `SecaoDoDossie.tsx`; `esAvisoDeFinanciacion` en `lib/notifications/sons-da-org.ts` y `lib/notifications/push-dos-avisos.ts`; la pantalla `/app/settings/financiera` en `lib/navigation/catalogo.ts`; las acciones `autoventa_precalificacion.*` y `autoventa_financiera.*` en `lib/audit/actions.ts`; `resolver.ts` en `tests/unit/chamadores-do-envio-tratam-org-parada.test.ts` y el dominio de Decreditos en `tests/unit/branding.test.ts`; `TEXTOS_AUTOVENTA_FINANCIACION` en `lib/i18n/dicionario.ts`.
  - `tests/invariants/rls-completude-varredura.test.ts`: `autoventa_fichas` en `PROVA_PROPRIA`, apuntando a su invariante.
  - `package.json`: los comandos `autoventa:probar-agente` y `autoventa:probar-agente:sembrar`.
  - Calendario de contenido (F3, migración 9913): la entrada "Conteúdo" en CRM (`lib/navigation/catalogo.ts` y la lista exacta de `tests/unit/navegacao-registry.test.ts`), los puntos `contenido_semana` y `contenido_otra_version` en `lib/ai/pontos/registro.ts`, las acciones `autoventa_contenido.*` en `lib/audit/actions.ts`, el cron `autoventa-contenido-semanal` en `docker/scheduler/entrypoint.sh`, `TEXTOS_AUTOVENTA_CONTENIDO` en `lib/i18n/dicionario.ts` y las dos tablas en `PROVA_PROPRIA`.
  - Marketplace (migración 9918): la entrada "Marketplace" en CRM (`lib/navigation/catalogo.ts` y la lista exacta de `tests/unit/navegacao-registry.test.ts`), las acciones `autoventa_marketplace.*` en `lib/audit/actions.ts`, `TEXTOS_AUTOVENTA_MARKETPLACE` en `lib/i18n/dicionario.ts` y `autoventa_marketplace` en `PROVA_PROPRIA`. No confundirla con `autoventa_publicaciones`, que es del calendario de contenido.
  - Pruebas de pantalla del alta, `tests/e2e/wizard-do-funcionario.spec.ts` y `tests/e2e/vps-fresh-onboarding.spec.ts`: siguen el recorrido de `lib/onboarding/passos.ts` del fork (sin `/onboarding/funil`), marcan el rubro y eligen provincia en lugar de huso horario. Los casos del embudo corren en Configuración › Etapas del embudo, sobre el "Ventas" de la migración 9901; el de los modelos listos se quitó porque ninguna pantalla del fork los ofrece. Si el original cambia esos casos, se trae lo demás y se conserva este recorrido. El QR (J1.5) necesita la versión de WAHA de producción, así que `e2e.yml` usa la misma etiqueta que `docker-compose.prod.yml` y `tests/unit/e2e-parte-4-fala-com-os-servicos-do-runner.test.ts` lo exige. Las filas J1.3, J1.4, J1.7 y J1.26 a J1.29 de `docs/testing/user-journey-map.md` acompañan el cambio.
  - Pruebas del original adaptadas a la marca y al menú del celular: `tests/e2e/signup-journey.spec.ts` (el saludo dice AutoVenta), `tests/e2e/celular-cabe-na-tela.spec.ts`, `tests/e2e/interface-por-vinculo.spec.ts` y `tests/e2e/navegacao.spec.ts` (esperan los enlaces de `lib/autoventa/navegacion-celular.ts`).
  - Piezas y publicación (F4, migración 9919): las acciones `autoventa_contenido.piece_created`, `schedule_cancelled` y `publishing_updated` en `lib/audit/actions.ts`, el cron `autoventa-publicaciones` en `docker/scheduler/entrypoint.sh`, la dependencia directa `sharp` en `package.json` (ya venía con `next`; el lock no suma paquetes), las dos tablas en `PROVA_PROPRIA` y los registros de `tests/unit/branding.test.ts`, `tests/unit/identificadores-que-cruzam-fronteira.test.ts` y `tests/unit/rotulo-do-contato.test.ts`.
  - Pruebas del original adaptadas a lo que AutoVenta sacó o cambió (al sincronizar se conserva la versión del fork):
    - Sin selector de idioma: `tests/e2e/helpers/idioma.ts` escribe la preferencia de la persona en la base (`definirIdioma`, `trocarIdioma`). La usan `central-avisos-destino`, `encerramento-atendimento`, `agenda-presenca-recuperacao`, `skills-versao-nova-do-catalogo`, `extensoes-recuperacao`, `i18n-espanhol-na-tela` y `moeda-da-organizacao`.
    - Guardar la organización la deja en español: `moeda-da-organizacao` devuelve el idioma al terminar. Sin eso fallan `webhooks` y `system-update`, que corren después en la misma base. La misma prueba espera la unidad nueva en pesos argentinos, porque la moneda es de cada unidad.
    - Solo tema claro: `agenda-kit-visual`, `aparencia-templates`, `inbox-selecionada-no-escuro`, `logo-moldura-no-tema-escuro` y `extensoes-recuperacao` miden el claro, y las del inbox, la apariencia y el logo comprueban además que una preferencia vieja por el oscuro no cambie nada.
    - Embudo "Ventas" en lugar de "Pedidos": `pipelines-gestao`. Alta de cliente con nombre y correo, sin plan: `organizacoes-criacao-convite-e-cache`, `molde-de-ia-empresas-novas` y `cobranca-desligada`.
  - Respuestas en grupos (para las novedades del stock, migración 9912): en `lib/grupos/ingest.ts`, el campo opcional `citacaoId` de `EntradaDeGrupo`, la función `idDaMensagemCitadaNoGrupo`, el método opcional `mensagemCitada` de la interfaz del banco y el `reply_to_message_id` en la fila del mensaje; en `lib/waha/ingest.ts`, el `citacaoId` que `ingerirMensagemDeGrupo` pasa. Test en `lib/grupos/citacao-no-grupo.test.ts`.
  - Marca de la agencia: el paso `marca` en `lib/onboarding/passos.ts` y `lib/schemas/onboarding.ts` (y sus pruebas: `lib/onboarding/passos.test.ts`, `tests/e2e/wizard-do-funcionario.spec.ts` y `tests/e2e/vps-fresh-onboarding.spec.ts`), las acciones `onboarding.marca_*` y `autoventa_marca.updated` en `lib/audit/actions.ts`, `TEXTOS_AUTOVENTA_MARCA` en `lib/i18n/dicionario.ts`, el link en `app/app/settings/marca/page.tsx` y `/app/products/aspecto` en la lista de `tests/unit/navegacao-completude.test.ts`. El link al Instagram de la agencia amplía el motivo de `instagram.com` en `tests/unit/branding.test.ts`.
  - `lib/audit/actions.ts`: las acciones `autoventa_novedad_de_stock.aplicada` e `ignorada`; `tests/invariants/rls-completude-varredura.test.ts`: `autoventa_novedades_de_stock` en `PROVA_PROPRIA`.
  - Aviso de transferencia al vendedor (`lib/autoventa/aviso-al-vendedor.ts`): en `lib/escalacao/aviso-de-handoff.ts`, el destino por `resolveDestinoDoEnvio`, la espera del reparto (`repartoEnCurso`) y el JID que solo se registra para el número de la empresa; en `lib/escalacao/numero-interno-de-aviso.ts`, el parámetro opcional `textoDeSaida` de `ehNumeroInternoDeAviso`, que pasan `lib/waha/ingest.ts` y `lib/escalacao/resposta-whatsapp-ao-caso.ts`; el valor `transferencia` en `lib/escalacao/membros-do-aviso.ts`; y el texto del interruptor en `AvisoDeTransferencia.tsx` y los diccionarios.

## Cambios chicos: verificación mínima

La verificación completa de `CLAUDE.md` (typecheck, `eslint .`, `pnpm test:unit` sin ruta, prueba visual con `next build`) recorre un repo de más de 9.000 archivos TypeScript y 4.700 tests, y cuesta lo mismo para una línea que para una funcionalidad entera. En un cambio chico esta sección reemplaza las reglas "Gate escolhido não é suíte", "test:unit sem caminho" y el punto 12 de la Definition of Done.

**Es cambio chico** cuando toca pocos archivos y ninguna de estas áreas: migraciones o `baseline.sql`, RLS, roles o autenticación, rutas que escriben datos (POST, PATCH, DELETE), webhooks o envío de mensajes, Docker, compose o variables de entorno, pantallas nuevas o el menú. Ejemplos: un texto, un estilo, un ajuste dentro de un componente o una función acotada.

**Qué se corre:**

1. `pnpm typecheck`, el único paso que recorre todo el repo, porque un error de tipos puede aparecer lejos del archivo tocado.
2. `pnpm eslint <archivos tocados>`.
3. `pnpm vitest related --run <archivos tocados>`, que corre solo los tests que importan esos archivos.

**Qué no se corre:** la suite completa de `test:unit`, `eslint .`, `test:db` ni la prueba visual con build de producción. La suite completa la corre el CI en el pull request (`ci.yml` se dispara con `pull_request`), y no se mergea con el CI en rojo.

**Cómo se aplica:**

- Al empezar, Claude dice si clasifica el pedido como cambio chico. Quien pide puede forzarlo con "cambio chico" o pedir lo contrario con "verificación completa".
- Si durante el trabajo aparece que el cambio llega a una de las áreas excluidas, se pasa al proceso completo y se avisa.
- Al terminar se informa qué se corrió y qué quedó para el CI, para que nadie confunda la verificación mínima con la completa.

## Sincronización con el original

- Remote `upstream`: `https://github.com/melgarafael/DeskcommCRM.git`.
- Base del fork: versión **v1.121.0** (20/11/2026). El original estaba en v1.146.0 el 12/12/2026.
- Propuesta, pendiente de decisión: traer cambios por **versión** y no por commit, en una rama `sync/upstream-vX.Y.Z`, con CI en verde y copia de seguridad de la base antes de aplicar las migraciones nuevas.
