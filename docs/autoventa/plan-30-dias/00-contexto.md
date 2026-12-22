# Contexto del negocio

Lo que Claude Code necesita saber de AutoVenta para tomar buenas decisiones de producto. Los datos de cada agencia no van acá: viven en la base.

## Qué vende AutoVenta

Un servicio mensual para agencias y concesionarias de autos de Neuquén y el Alto Valle con cuatro partes:

1. Agente de IA que responde por WhatsApp, Instagram y Messenger, califica al interesado y agenda la visita.
2. Calendario de contenido orgánico para Instagram: ideas, guiones, copys y cómo grabar cada video.
3. Edición con IA de los videos que se graban en la agencia.
4. Gestión de la pauta en Meta.

Frase de presentación: «AutoVenta convierte las consultas de tu agencia en visitas: atraemos clientes con pauta y contenido y les respondemos al instante, a cualquier hora, con tu stock real».

## Cliente ideal

Agencia de Neuquén con al menos 30 unidades en stock, en su mayoría usados en buen estado, sobre todo autos, camionetas y SUV, con al menos un empleado. Quedan fuera motos, camiones, náutica y maquinaria agrícola.

## El equipo

Dos socios. Tomás hace producto e IA y arma el calendario de contenido. Su socio lleva lo comercial y la pauta. Graban juntos en las agencias.

## Cómo entra un interesado

- La pauta de Meta lleva directo al WhatsApp que atiende la IA.
- Marketplace lleva a Messenger, donde responde la IA y deriva a WhatsApp cuando el interesado califica.
- El contenido orgánico de Instagram invita a comentar. La IA atiende el mensaje directo y deriva a WhatsApp si califica. Hoy los comentarios se contestan a mano.
- Cada agencia recibe un número de WhatsApp nuevo, conectado por WAHA, que atiende la IA. El dueño sigue con su número personal.
- Al agendar una visita en la agenda propia de AutoVenta, la IA pide el WhatsApp del interesado, avisa a la agencia quién va, qué unidad quiere ver y si financia, paga al contado o entrega un usado, y media hora antes le manda al interesado un mensaje suave: que lo esperan para tomar un café y charlar sobre la unidad. Los test drives no se agendan: si surgen, el vendedor los propone en el momento.
- Un vendedor de la agencia toma las derivaciones en horario comercial.

## Cuenta propia

`@autoventa.ia` en Instagram. Su contenido busca conseguir reuniones presenciales con dueños de agencias, con el primer contacto por mensaje directo. Puede ser talking head, talking head con B-roll o solo B-roll, con una o dos publicaciones por día. En este plan AutoVenta se trata como una agencia más (el "cliente cero") para que el sistema de contenido se pruebe primero en casa.

Marca de AutoVenta (para cargar en su ficha en F1):

- Logo completo `docs/brand/autoventa-logo.svg` (símbolo, "Auto" en celeste y "Venta" en naranja, texto en trazos) y símbolo solo `docs/brand/autoventa-icon.svg`.
- Colores: celeste de marca `#3874f9`, naranja de marca `#fe6700` (solo decorativo, nunca en texto ni en el foco), celeste de botones y enlaces `#2765ed` (el `#3874f9` no llega al contraste 4,5:1 con texto blanco), fondo `#f7f7f7`, texto `#000000` o `#141414`. Interfaz solo en modo claro.
- Tipografías: Atkinson Hyperlegible 400 y 700 para todo; IBM Plex Mono 400 y 500 para datos de ancho fijo. Están en `app/fonts/`.
- Tono: directo y concreto, en español rioplatense con voseo, hablándole al dueño de la concesionaria de lo que el sistema hace con su stock y sus clientes, sin jerga técnica.

## Estado al 20 de diciembre de 2026

- Todavía no hay ningún cliente que haya pagado. Hay agencias en período de prueba. Por eso el plan prioriza lo que esas agencias usan y deja el resto en "por ahora no".
- Producción multi-tenant en una sola VPS con Supabase adentro (ver `AUTOVENTA.md`).
- Modelo del agente: DeepSeek, elegido desde la interfaz de IA.
- El agente todavía no agenda visitas: el prompt de concesionaria (`lib/onboarding/prompt-de-concesionaria.ts`) le pide que no las confirme. Lo resuelve F0.
- Instagram y Messenger entran por Zernio.
