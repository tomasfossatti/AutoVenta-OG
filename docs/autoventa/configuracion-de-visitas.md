# Configurar visitas, recordatorios y avisos en AutoVenta

Guía para dejar andando el circuito completo de una visita: el agente de Instagram y Messenger consigue los datos, agenda, la concesionaria recibe el aviso en su WhatsApp y el cliente recibe el recordatorio. Todo se hace desde la pantalla, sin tocar código.

Los campos "Auto de interés" y "Forma de pago", y los renglones de la visita en el aviso, llegan con la migración 9906 (rama `claude/autoventa-visita-datos`). Sin ella, el resto de la guía vale igual.

Los nombres de menú son los que se ven con la interfaz en español. Si alguno no coincide, buscá la pantalla por la ruta que figura entre paréntesis.

## 1. Seguimiento de Instagram y Messenger (20 a 22 horas después del último mensaje)

Meta deja que el bot escriba en Instagram y Messenger hasta 24 horas después del último mensaje **del cliente**; los mensajes propios no reinician el reloj. Un seguimiento entre las 20 y las 22 horas llega con margen antes de que se cierre la ventana.

Pantalla: **IA › Seguimientos** (`/app/ai/followups`) › **Nuevo flujo**.

1. **Disparador:** "Silencio".
2. **Minutos de silencio:** `1200` (20 horas sin mensaje del cliente).
3. **Silencio máximo, en minutos (opcional):** `1320` (22 horas). Con el tope, el flujo no alcanza a quien ya pasó las 22 horas, que es justo quien está por quedar fuera de la ventana.
4. **Pausa antes de volver a empezar (horas):** `24`.
5. **Cuántas veces como máximo, por contacto (opcional):** `1`. El silencio no se renueva solo (nada cambia mientras el cliente no escribe), así que sin tope el flujo volvería a arrancar después de cada pausa.
6. **Empezar solo si el equipo ya respondió el último mensaje del cliente:** activado. Así el seguimiento no le escribe a alguien que quedó esperando una respuesta nuestra.
7. Paso del flujo: un mensaje del agente con el texto de abajo como instrucción. Activá el flujo.

El disparador no tiene filtro por canal: alcanza a todo contacto en silencio. Si el paso usa al agente de IA, el sistema saltea a los contactos cuyo canal no tiene un agente publicado. Con WhatsApp atendido por personas, revisá en **Canales › Conexiones** (`/app/connections`) que el número de WhatsApp no tenga el agente habilitado antes de activar el flujo, y probalo con un contacto de prueba.

Instrucción para el paso del agente (pegar tal cual):

```
Retomá la conversación con una sola pregunta corta y concreta sobre lo último que habló el cliente (el auto que consultó, la financiación o el usado). No repitas información que ya le diste. Si ya tiene visita agendada, no lo apures: preguntá si le queda alguna duda antes de venir. Si no tiene visita, ofrecé dos horarios concretos para que pase a ver el auto. Nunca prometas precios ni tasaciones.
```

## 2. Recordatorio de la visita (entre 2 y 3 horas antes)

Pantalla: **Agenda › Tipos de cita** (`/app/settings/tenant/agenda`) › el tipo "Visita o test drive".

1. Activá **Avisar al cliente antes de la cita, por WhatsApp**.
2. **Agregar recordatorio** dos veces: `180` minutos antes y `120` minutos antes. Si preferís uno solo, dejá `150`.
3. **Mensaje de este recordatorio** (uno por recordatorio). Variables disponibles: `{{primeiro_nome}}`, `{{nome}}`, `{{tipo}}`, `{{dia}}`, `{{hora}}`, `{{quando}}`, `{{endereco}}`.

Texto para 180 minutos:

```
¡Hola, {{primeiro_nome}}! Te esperamos hoy a las {{hora}} para ver el auto. La dirección es {{endereco}}. Si te surge algo, avisanos por acá y lo pasamos para otro horario.
```

Texto para 120 minutos:

```
{{primeiro_nome}}, en un par de horas nos vemos ({{hora}}, {{endereco}}). Cualquier cosa, escribinos por acá.
```

Cómo elige el canal: si el contacto tiene número de teléfono, el recordatorio sale por WhatsApp; si no, por el canal social donde conversó. En Instagram y Messenger solo sale si el cliente escribió en las últimas 24 horas; fuera de esa ventana no se marca como enviado y el equipo recibe un aviso. Por eso el agente pide el WhatsApp al agendar (ver el punto 4).

La pausa de la IA en WhatsApp no frena el recordatorio: lo manda el sistema, no el agente. Lo que sí lo frena es el horario de envío del canal (por defecto entre las 7 y las 22).

## 3. Aviso de cada visita al WhatsApp de la concesionaria

Pantalla: **Agenda › Aviso de cita** (`/app/agenda/avisos`).

1. Elegí el número o el grupo de WhatsApp que recibe los avisos.
2. Encendé el aviso y tocá **Enviar prueba**: tiene que llegar un mensaje de prueba.
3. Desde ese momento, cada visita marcada, remarcada o cancelada llega con el primer nombre del cliente, el tipo de cita, el día y la hora, quién atiende y de dónde vino. Si la operación tiene los datos, suma el auto de interés, la forma de pago y el usado (marca, modelo, año y kilómetros).

Los avisos que caen entre las 22 y las 7 no se mandan en el momento: se juntan en el resumen de las 7.

## 4. Instrucciones del agente para agendar

Pantalla: **IA › Agentes** (`/app/ai/agents`) › el agente de Instagram y Messenger › instrucciones. Pegá este bloque al final, guardá como borrador, probalo con **Probar** y publicá.

```
## Al agendar una visita

Antes de confirmar el horario, conseguí estos datos, de a uno y sin interrogar:

1. El auto que le interesa. Buscalo en el stock con la herramienta de productos y guardalo en la operación con crm_update_lead, en el campo auto_de_interes, con marca, modelo, versión y año tal como figura en el stock. Si el cliente no eligió una unidad, preguntale cuál quiere ver.
2. Cómo piensa pagar. Guardalo en forma_de_pago: "contado", "financiado" u "otro" (plan de ahorro, permuta sin diferencia, etc.). Si no lo sabe todavía, no insistas.
3. Si entrega un usado. Si dice que sí, guardá usado_entrega en verdadero y pedí marca, modelo, año y kilómetros (usado_marca, usado_modelo, usado_anio, usado_kilometros). Nunca le digas cuánto vale el usado: eso lo define la concesionaria.
4. Su WhatsApp, para mandarle el recordatorio y avisarle si hay cambios. Registralo con la herramienta de proponer dato del contacto (campo phone_number).
5. Su email, para mandarle la invitación del calendario. Registralo con la misma herramienta (campo email). Decile que el equipo lo confirma; no le prometas que la invitación ya salió.

Guardá solo lo que el cliente dijo. Si no dio un dato, preguntá; no lo deduzcas.

Después de agendar, confirmá en un solo mensaje el día, la hora y la dirección de la concesionaria, y preguntá si necesita algo más para venir.
```

Sobre el email y la invitación de Google Calendar: el sistema invita al cliente cuando el email está en su ficha. La IA no escribe el email en la ficha: lo propone, y una persona del equipo lo aprueba en la ficha del contacto. Si se aprueba antes de agendar, la invitación sale con el turno. Si se aprueba después, la invitación sale recién con la próxima modificación del turno (por ejemplo, un cambio de horario o de nota).

## 5. Botón en el primer mensaje privado después de un comentario

Hoy no está disponible: la conexión con Instagram y Facebook pasa por Zernio, y el código de AutoVenta no manda botones ni respuestas rápidas por ese canal. Queda pendiente verificar en la documentación de Zernio si lo permite.

Mientras tanto, el primer mensaje puede invitar a responder con una palabra:

```
¡Hola! Vi tu comentario. ¿Querés que te pase precio, fotos y opciones de financiación? Respondé "sí" y te cuento por acá.
```
