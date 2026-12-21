# F0 · Visitas agendadas por el agente

## Objetivo

Que el agente agende la visita a la agencia en la agenda propia de AutoVenta, avise a la agencia quién va y a qué, y que media hora antes el interesado reciba un mensaje suave invitándolo a pasar. Hoy el agente no puede: su prompt le dice que no confirme visitas.

## Decisiones de Tomás (21/12/2026)

- Se usa la agenda propia de AutoVenta (Agenda), no Google Calendar.
- Recordatorio 30 minutos antes, en tono suave. Idea de texto: «¡Hola {{nombre}}! Te esperamos en {{lugar}} a las {{hora}} para tomar un café y charlar sobre el {{unidad}}». El texto final lo aprueba Tomás.
- Test drive: no se agenda ni se ofrece desde el sistema. Si surge, el vendedor lo propone en el momento.

## Revisar antes de construir

- Las herramientas de agenda que ya existen en `lib/mcp/tools/agendamento.ts`: `crm_find_free_slots`, `crm_book_appointment`, `crm_find_and_book_appointment`, `crm_reschedule_appointment`, `crm_cancel_appointment`, `crm_confirm_appointment` y `crm_set_appointment_outcome`. En qué paquete están y si el agente del onboarding (paquete `vender`, `lib/ai/agents/capacidades-padrao.ts`) las recibe.
- El prompt de concesionaria (`lib/onboarding/prompt-de-concesionaria.ts`): hoy dice «No tenés las condiciones de financiación ni la agenda de visitas» y «No confirmes visitas ni test drives». Hay que cambiar la parte de la agenda y dejar igual la de financiación.
- El recordatorio: `app/api/v1/cron/agenda-reminder` (cada 5 minutos) lee `calendar_event_types.reminder_enabled`, `reminder_minutes_before` y el texto del recordatorio con variables `{{…}}`. Respeta la ventana de envío y, en Instagram y Messenger, la ventana de 24 h desde el último mensaje del interesado.
- `lib/agenda/consulta.ts` y `lib/agenda/horarios-livres.ts` para horarios de atención y huecos libres.
- `lib/escalacao/` y `request_human_handoff` para el aviso a la agencia.

## Qué construir

1. Un tipo de cita "Visita a la agencia" que nace con la organización (o al cargar la ficha de F1), con recordatorio activado a 30 minutos y el texto suave como modelo. Las agencias que ya existen lo reciben con una migración `99NN` con su reversión, sin pisar un tipo que ya hayan creado.
2. El agente de concesionaria recibe las herramientas de agenda y el prompt cambia: ofrece dos o tres horarios libres, pide el WhatsApp del interesado antes de confirmar si la conversación viene de Instagram o Messenger, confirma la visita y no menciona test drive.
3. Al confirmar, aviso a la agencia (Central de avisos y el canal que ya usa la derivación) con quién va, cuándo, qué unidad quiere ver y si financia, paga al contado o entrega un usado, según lo que haya en el negocio.
4. La visita queda vinculada al negocio del embudo Ventas, y el vendedor marca si el interesado vino o no (`crm_set_appointment_outcome` o la pantalla de Agenda). F9 cuenta las visitas agendadas y cumplidas de ahí.

## Fuera de alcance

- Google Calendar.
- Agendar test drives.
- Recordatorios por correo.

## Criterios de aceptación

- En una conversación de prueba, el agente ofrece horarios que coinciden con los libres de la Agenda y agenda la visita.
- La visita aparece en la Agenda vinculada al contacto y al negocio.
- El recordatorio sale entre 30 y 35 minutos antes, con el texto aprobado, en una conversación de WhatsApp de prueba.
- El agente no ofrece ni agenda test drives.
- La agencia recibe el aviso con quién va, cuándo y qué unidad.
- Nota `.changes/autoventa-visitas.md`.

## Necesita de Tomás

El texto final del recordatorio, y una conversación de prueba por WhatsApp en local (escanear el QR en Conexiones) para ver el recordatorio llegar.
