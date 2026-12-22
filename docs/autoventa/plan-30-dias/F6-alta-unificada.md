# F6 · Alta unificada

## Objetivo

Que dar de alta una agencia sea completar un formulario y conectar sus canales, y que al terminar quede andando el agente, la ficha, el catálogo y el primer calendario.

## Revisar antes de construir

- Admin › Tenants › Nueva (`.changes/autoventa-alta-de-cliente-simple.md`) y el onboarding completo (`app/onboarding/*`): qué crea cada paso, en especial el agente con su prompt y el embudo Ventas.
- La carga de stock por planilla (`.changes/autoventa-ficha-del-vehiculo.md`).
- Las conexiones: WAHA por QR, Zernio para Instagram y Messenger, Google Calendar, Meta Ads.
- La skill `.claude/skills/deskcomm-cliente-novo`, que ya describe un alta de cliente del original.

## Qué construir

1. Un recorrido de alta en pasos, que retoma donde quedó si se corta:
   1. Datos de la agencia y ficha de marca (F1).
   2. Stock: planilla modelo o carga una por una, con fotos.
   3. Agente: se crea desde la ficha, con zona, horarios, derivación y tono, con las herramientas de agenda y el tipo de cita "Visita a la agencia" de F0.
   4. Canales: lista de lo que falta conectar, con el estado de cada uno y el botón que lleva a hacerlo (QR de WAHA, Zernio, Google Calendar, Meta Ads).
   5. Revisión final: catálogo publicado (F5), primer calendario generado (F3) y una conversación de prueba con el agente.
2. Al final, un resumen con lo que quedó listo y lo que falta, que se puede mandar al dueño.
3. Medición: cuánto tiempo pasó entre el primer paso y el último, guardado por organización.

## Fuera de alcance

- Cobro y facturación.
- Crear la VPS: producción es una sola instalación multi-tenant.

## Criterios de aceptación

- Con los datos de una agencia de prueba a mano, el alta completa se hace en menos de medio día, y el tiempo queda medido.
- Ningún paso exige tocar código, la base o el servidor.
- Si se corta en el paso 3, al volver retoma en el paso 3 con lo cargado.
- El agente creado pasa los casos de F2.

## Necesita de Tomás

Una agencia real, o un juego completo de datos de prueba, para hacer el alta de punta a punta en F9.
