---
documento: AutoVenta — producto y parte comercial
destinatario: un modelo de IA que necesita entender AutoVenta para responder, vender, escribir textos o trabajar sobre el código
idioma: español rioplatense
fecha: 2026-12-13
fuente: repositorio tomasfossatti/AutoVenta-OG (rama principal al 13/12/2026), sobre todo AUTOVENTA.md, .changes/autoventa-*.md, supabase/migrations/*_99NN_autoventa_*.sql, lib/onboarding/prompt-de-concesionaria.ts y lib/mcp/tools/autoventa.ts
etiquetas_de_certeza:
  CONFIRMADO: está en el código o en las notas de cambio del repositorio
  INFERIDO: se deduce del diseño del producto, pero nadie lo escribió como decisión
  PENDIENTE: no hay decisión tomada; no presentarlo como hecho
---

# AutoVenta: producto y parte comercial

## Cómo leer este documento

- Cada afirmación importante lleva una etiqueta: `[CONFIRMADO]`, `[INFERIDO]` o `[PENDIENTE]`. Si vas a prometerle algo a un cliente, usá solo lo `[CONFIRMADO]`, y antes verificalo en la interfaz.
- Las rutas de archivo sirven para comprobar una afirmación en el código. Si el código y este documento no coinciden, manda el código.
- La sección 9 lista lo que el producto **no** hace. Leela antes de redactar cualquier texto comercial.
- La sección 12 tiene un resumen en formato de datos para cargar como contexto corto.

---

## 1. Qué es AutoVenta, en una oración

AutoVenta es un CRM con un agente de IA para concesionarias y agencias de autos de Argentina, que atiende las consultas que llegan por WhatsApp, Instagram y Facebook, responde con el stock real de la agencia, junta los datos del usado que el cliente quiere entregar y le pasa la conversación al vendedor cuando la consulta está lista para cerrar. `[CONFIRMADO]`

Frase pública de la página de inicio `[CONFIRMADO]` (`lib/i18n/autoventa-publico.ts`):

> El agente de IA que atiende el WhatsApp de tu concesionaria con tu stock real, junta los datos del usado para la tasación y le pasa al vendedor la consulta lista para cerrar.

### Origen técnico

- AutoVenta es un **fork** de DeskcommCRM, un CRM brasileño open source con licencia MIT. `[CONFIRMADO]`
- Base del fork: DeskcommCRM **v1.121.0** (20/11/2026). El original iba por v1.146.0 el 12/12/2026. `[CONFIRMADO]`
- Del original hereda casi todo el núcleo: bandeja de conversaciones, embudos, contactos, agentes de IA, agenda, campañas, métricas, multiempresa con aislamiento de datos y auditoría. AutoVenta le agrega el rubro automotor, el idioma, la moneda y la marca. `[CONFIRMADO]`
- Nombre del producto: siempre **AutoVenta**. No usar "Deskcomm" ni "Tempiax" en pantallas, textos para clientes ni documentación nueva. `[CONFIRMADO]`

---

## 2. Glosario del rubro

El agente y la interfaz usan estas palabras. Un modelo que escriba sobre AutoVenta debe usarlas con este sentido.

| Término | Significado en AutoVenta |
|---|---|
| Concesionaria / agencia | El cliente de AutoVenta. Vende autos 0 km, usados o ambos. |
| Interesado | La persona que consulta (en el código, *lead*). |
| Operación | La venta en curso de un interesado (en el código, *deal*). |
| Unidad | Un vehículo concreto del stock, con su ficha. |
| 0 km | Auto nuevo. |
| Usado | Auto con dueño anterior, sea del stock o el que trae el cliente. |
| Usado en parte de pago / permuta | El auto que el cliente entrega para pagar parte del nuevo. |
| Tasación | El valor que la agencia le pone al usado del cliente. Siempre lo define una persona. |
| Seña | Pago inicial que reserva una unidad. |
| Formulario 08 | Documento de transferencia de un usado en Argentina. |
| Transferencia | Trámite de cambio de titular de un usado. |
| Patentamiento | Inscripción de un 0 km a nombre del comprador. |
| Patente / dominio | La matrícula del vehículo. |
| Derivar | Pasarle la conversación del agente de IA a un vendedor humano. |

---

## 3. Para quién es

### Cliente ideal `[INFERIDO]`, con base `[CONFIRMADO]`

- **Concesionarias y agencias de autos chicas o medianas de Argentina.** `AUTOVENTA.md` dice "pensado para una agencia chica: las pantallas y los textos no deben exigir conocimientos técnicos al dueño ni al vendedor". `[CONFIRMADO]`
- Venden 0 km, usados o ambos: el onboarding pregunta exactamente eso. `[CONFIRMADO]`
- Cualquier provincia: el onboarding ofrece las 23 provincias y CABA, con Neuquén marcada de entrada porque las primeras agencias del proyecto son de ahí. `[CONFIRMADO]`
- Reciben consultas por WhatsApp, Instagram y Facebook, en muchos casos a partir de publicaciones en Instagram, Marketplace o Mercado Libre (el prompt del agente menciona esas tres fuentes). `[CONFIRMADO]` en el prompt, `[INFERIDO]` como patrón del mercado.
- Trabajan con precios en pesos o en dólares, a veces mezclados en el mismo stock. `[CONFIRMADO]`

### Personas que usan el sistema `[CONFIRMADO]`

| Persona | Qué hace en AutoVenta | Papel en el sistema |
|---|---|---|
| Dueño o gerente | Configura la agencia, carga o importa el stock, pone el valor de las tasaciones, anula señas, mira el desempeño. | `manager` o `admin` |
| Vendedor | Recibe las conversaciones derivadas, mueve operaciones en el embudo, pide tasaciones, registra señas, papeles y entrega. | `agent` |
| Consulta | Ve información sin modificar. | `viewer` |
| Agente de IA | Atiende, consulta stock, anota datos, pide tasaciones, deriva. No cierra ventas ni pone valores. | Asignado de primera clase, con reglas propias |
| Operador de AutoVenta | Da de alta cada agencia como una organización separada desde Admin › Tenants › Nueva, con nombre y correo del responsable. | Administrador de plataforma |

Para quién **no** es, hoy: concesionarias que necesitan integración con sistemas de terminales (DMS), cotización de financiación automática o facturación electrónica dentro del CRM. Nada de eso existe en AutoVenta. `[CONFIRMADO]` por ausencia en el código.

---

## 4. Qué dolor tiene ese cliente

No hay investigación de mercado en el repositorio. Los dolores siguientes se deducen de lo que el producto resuelve y de cómo está escrito el prompt del agente. Tratalos como `[INFERIDO]` hasta que haya entrevistas con agencias que los confirmen.

| # | Dolor | Cómo se manifiesta en la agencia |
|---|---|---|
| D1 | Consultas que llegan a toda hora y quedan sin respuesta | El interesado escribe a la noche o el domingo desde un aviso; cuando el vendedor contesta, ya habló con otra agencia. |
| D2 | Mensajes vagos que consumen tiempo | "precio?", "info", "sigue disponible?" sin decir qué auto. El vendedor pierde tiempo averiguando de qué aviso viene. |
| D3 | Stock desactualizado en la conversación | Se ofrece una unidad que ya está señada o vendida, o se da un precio viejo. |
| D4 | El usado del cliente se valúa "a ojo" en el chat | Un vendedor tira un número para no perder al cliente y después la agencia no lo puede sostener. |
| D5 | El seguimiento vive en la cabeza del vendedor o en una planilla | Nadie sabe en qué etapa está cada interesado; si el vendedor falta o se va, se pierde la cartera. |
| D6 | Señas y papeles sin control | Dos vendedores reservan la misma unidad; no hay registro claro de comprobantes, 08, transferencia o fecha de entrega. |
| D7 | Herramientas pensadas para otro país o rubro | CRMs genéricos en inglés o portugués, en reales, con campos que no sirven para autos. |
| D8 | No saber qué anuncio trae ventas | La agencia paga publicidad y no puede unir la venta cerrada con el anuncio que la originó. |

---

## 5. Cómo lo soluciona AutoVenta

| Dolor | Solución en el producto | Certeza |
|---|---|---|
| D1 | Agente de IA que responde al instante en los canales donde está habilitado, con mensajes cortos y en voseo. | `[CONFIRMADO]` |
| D2 | El prompt obliga al agente a hacer **una sola pregunta concreta** para identificar el auto, y a derivar si después de dos intentos no entiende. | `[CONFIRMADO]` |
| D3 | Antes de hablar de una unidad, el agente busca en el catálogo. Solo ofrece las que figuran como **disponible**, con el precio cargado y en su moneda. Una unidad señada deja de ofrecerse sola. | `[CONFIRMADO]` |
| D4 | El agente anota los datos del usado y **pide** la tasación al equipo. Un gerente pone el valor, con vencimiento (7 días por defecto). El agente solo repite un valor vigente; la herramienta ni siquiera le devuelve el número en otros casos. | `[CONFIRMADO]` |
| D5 | Embudo "Ventas" de ocho etapas, con el agente moviendo la operación por siete de ellas y el vendedor viendo todo en un tablero. | `[CONFIRMADO]` |
| D6 | Sección "Seña y cierre": una unidad no puede tener dos señas vigentes, el comprobante queda adjunto, y los trámites y la entrega quedan registrados. Solo un gerente anula una seña, con motivo. | `[CONFIRMADO]` |
| D7 | Interfaz en español rioplatense, pesos argentinos y dólares con convención local (US$ 28.500,00), hora de Argentina, CUIT y DNI en los textos, política de privacidad con la Ley 25.326. | `[CONFIRMADO]` |
| D8 | Integraciones heredadas con Meta Ads y Google Ads que devuelven al anuncio las ventas que trajo. | `[CONFIRMADO]` que existen en el núcleo; `[PENDIENTE]` probarlas con una agencia real. |

### La idea central de la propuesta `[INFERIDO]`

La IA hace el trabajo repetitivo de la primera respuesta y de juntar datos, y las decisiones con plata (precio fuera del catálogo, valor del usado, seña, crédito, fecha de entrega) quedan siempre en manos de una persona. Ese límite está escrito en el prompt y, en los casos de tasación y seña, también en las herramientas: el agente no tiene forma técnica de registrar una seña ni de inventar el valor de un usado.

---

## 6. Qué hace el producto, módulo por módulo

### 6.1 Embudo "Ventas" `[CONFIRMADO]`

Migración `9901_autoventa_embudo_ventas`. Toda organización nueva nace con este embudo.

| Orden | Etapa | ¿La mueve el agente? |
|---|---|---|
| 1 | Consulta nueva | Sí |
| 2 | Respondida | Sí |
| 3 | Calificando | Sí |
| 4 | Visita o test drive agendado | Sí |
| 5 | Tasación y negociación | Sí |
| 6 | Señado | **No**, solo una persona (o el registro de la seña) |
| 7 | Vendido (ganada) | Sí |
| 8 | Perdido (perdida) | Sí |

- Vocabulario del embudo: Interesado, Operación, Vendido, Perdido.
- Las organizaciones creadas antes del fork conservan su embudo "Pedidos". Para sumarles "Ventas": `select fn_autoventa_sembrar_embudo_ventas('<id de la organización>')` y marcar el embudo en el agente desde IA › Agentes.

### 6.2 Stock y ficha del vehículo `[CONFIRMADO]`

Migración `9902_autoventa_ficha_del_vehiculo`, tabla `catalog_vehicle_details` (1:1 con el producto del catálogo). La pantalla se llama **Stock**.

| Campo | Valores |
|---|---|
| Estado | disponible, reservado, señado, vendido |
| Condición | 0 km, usado |
| Modelo, versión | texto (hasta 80 caracteres) |
| Año | 1950 a 2100 |
| Kilometraje | 0 a 2.000.000 |
| Combustible, transmisión, color | lista cerrada o texto corto |
| Precio y moneda | pesos (ARS) o dólares (USD), sin conversión automática |

- Carga: formulario o planilla. La planilla modelo trae las columnas de la ficha.
- Solo gerente o administrador cambia el estado de una unidad a mano.
- Mientras una unidad tiene seña vigente, no se puede devolver a "disponible" a mano.

### 6.3 Usado en parte de pago y tasación `[CONFIRMADO]`

Migración `9904_autoventa_usado_y_tasacion`, tabla `autoventa_tasaciones`, código en `lib/autoventa/tasacion.ts`.

- La operación tiene campos `usado_*`: marca, modelo, versión, año, kilómetros, combustible, transmisión, color, cantidad de dueños, estado y fotos. Aparecen cuando se marca que el cliente entrega un usado.
- El agente completa esos campos con lo que dice el cliente, y el sistema rechaza lo que el cliente no dijo.
- Flujo de la tasación:
  1. El vendedor (o el agente) **pide** la tasación. Estado `pendiente`.
  2. Un gerente o administrador carga valor, moneda y vencimiento (7 días por defecto). Estado `tasado`.
  3. El vendedor registra si el cliente la aceptó o la rechazó. Estado `aceptada` o `rechazada`.
  4. Retasar crea una tasación nueva; la anterior queda en el historial.
- El agente puede decir el valor solo si la tasación está vigente, aclarando que está sujeto a ver el auto en persona.

### 6.4 Seña y cierre `[CONFIRMADO]`

Migración `9905_autoventa_sena_y_cierre`, tablas `autoventa_senas` y `autoventa_cierres`, código en `lib/autoventa/sena.ts`.

- El vendedor registra la seña: monto, moneda, fecha, comprobante (PDF o foto) y la unidad que se reserva.
- Al registrarla: la unidad pasa sola a "señado", el agente deja de ofrecerla y la operación va a la etapa Señado.
- Una unidad no puede tener dos señas vigentes.
- Solo un gerente o administrador anula una seña, siempre con motivo; la unidad vuelve a disponible.
- En la misma sección: patente, formulario 08 (pendiente, firmado, certificado), transferencia (usados) o patentamiento (0 km), y fecha de entrega acordada.
- Al registrar la entrega: la seña queda aplicada, la unidad figura como vendida y la entrega ya no se puede cambiar.

### 6.5 Agente de IA para concesionarias `[CONFIRMADO]`

Prompt en `lib/onboarding/prompt-de-concesionaria.ts`; se genera al crear el agente desde el onboarding con el nombre de la agencia, lo que vende, la provincia y el tono elegido (cálido, directo o mínimo).

Lo que el agente intenta averiguar durante la charla, sin que parezca un formulario:

1. Qué auto le interesa (marca, modelo, versión, año, 0 km o usado, aviso de origen).
2. Cómo piensa pagar (contado, financiación, prendario, plan de ahorro).
3. Si entrega un usado y sus datos.
4. Para cuándo lo necesita y desde qué localidad escribe.
5. Si quiere visitar la agencia o hacer un test drive, y qué día le queda cómodo.

Herramientas del agente relevantes al rubro:

| Herramienta | Qué hace |
|---|---|
| `crm_search_products` | Busca unidades en el stock. Solo marca como disponible la unidad en estado `disponible`. |
| `crm_update_lead` | Anota datos en la operación, incluidos los del usado. |
| `autoventa_ver_tasacion` | Consulta la tasación del usado y devuelve una instrucción para el agente. Solo trae el valor si está vigente. |
| `autoventa_pedir_tasacion` | Pide la tasación al equipo, con un resumen. Es idempotente. |
| `autoventa_ver_cierre` | Consulta si hay seña, qué unidad está reservada y el estado de los trámites. No devuelve montos ni fecha de entrega. |
| `request_human_handoff` | Deriva la conversación a un vendedor, con un resumen de lo averiguado. |

El agente deriva a un vendedor cuando: la persona lo pide, ya se sabe qué auto busca y cómo paga, ya se pidió la tasación, no está de acuerdo con la tasación, la unidad no figura o no está disponible, quiere señar o visitar, dice que ya señó, pregunta por la entrega o por un crédito, hay un reclamo, o escribe por posventa. Además, frases como "quiero hablar con una persona" o "pasame con un vendedor" derivan en el acto, sin pasar por la IA.

Los agentes creados antes de cada etapa del fork **no** reciben solos las herramientas nuevas: hay que activarlas en IA › Agentes o recrear el agente desde el onboarding.

### 6.6 Canales `[CONFIRMADO]`

| Canal | Cómo se conecta | Notas |
|---|---|---|
| WhatsApp | WAHA (escaneando un QR) o API oficial de Meta (`meta_cloud`) | WAHA trae protección contra bloqueos: pausa entre mensajes, horario de envío y detección de pedidos de baja. |
| Instagram | Intermediario (Zernio) | El catálogo declara una conexión directa con Meta, pero no tiene transporte implementado (`lib/channels/social/porta.ts`). |
| Facebook Messenger | Intermediario (Zernio) | Igual que Instagram. |

La IA se habilita **por conexión** (`components/connections/ChannelAiAccess.tsx`), en dos modos: abierta para todos o en prueba, solo con números o cuentas de prueba.

Objetivo declarado de AutoVenta: WhatsApp atendido por personas con la IA pausada, e Instagram y Messenger con IA. `[CONFIRMADO]` como objetivo, `[PENDIENTE]` de verificar en cada instalación. Ojo: el prompt del agente dice "Atendés por WhatsApp", así que hoy el texto y el objetivo no coinciden (ver sección 10).

### 6.7 Funciones heredadas del núcleo `[CONFIRMADO]` que existan; `[PENDIENTE]` probarlas en el uso de una agencia

Estas pantallas vienen de DeskcommCRM y están disponibles en AutoVenta, traducidas al español:

- **Atención:** Inbox (bandeja de conversaciones en tiempo real), Radar, Agenda (con Google Calendar opcional), Respuestas rápidas.
- **CRM:** Embudos, Contactos, Empresas, Personas, Tareas, Campañas, Propuestas, Importaciones, Stock.
- **IA:** Agentes, Follow-ups (seguimientos automáticos), Flujos de atención, Ruteadores, Conocimiento (documentos que el agente consulta), Memoria, Casos, Alertas, Ejecuciones, Uso y presupuesto, Proveedores.
- **Canales:** Conexiones, Webhooks.
- **Análisis:** Desempeño, Meta de ventas, Meta Ads, Google Ads.
- **Organización:** usuarios y papeles, marca, seguridad (verificación en dos pasos opcional), auditoría de cambios.

### 6.8 Localización argentina `[CONFIRMADO]`

- Todo en español con voseo (más de 220 textos traducidos del portugués), sin selector de idioma.
- Moneda ARS por defecto; dólar escrito como en Argentina ("US$ 28.500,00", y "28.500" se lee veintiocho mil quinientos).
- Hora de Argentina (UTC-3) para todas las provincias.
- Horarios que el agente le dice al cliente en español ("martes 01/12 a las 09:00").
- Mensajes de error y de validación en español.
- Política de privacidad con la Ley 25.326 y la AAIP; CUIT en lugar de CNPJ.
- Solo modo claro. Marca AutoVenta: isotipo "A" celeste con tilde naranja, celeste #3874f9, naranja #fe6700, fondo #f7f7f7.

---

## 7. Cómo funciona por dentro

### 7.1 Recorrido típico de una consulta `[CONFIRMADO]` en cada paso

1. Un interesado escribe por Instagram desde una publicación: "¿Sigue disponible la Hilux SRV 2021?".
2. Se crea (o se reusa) el contacto y una operación en la etapa **Consulta nueva**.
3. El agente busca la unidad en el stock. Si está disponible, responde con kilómetros y precio en la moneda cargada, y pregunta si quiere verla.
4. Durante la charla anota en la operación cómo piensa pagar y si entrega un usado. Con marca, modelo, año y kilometraje del usado, pide la tasación.
5. Cuando la consulta está madura (sabe qué auto y cómo paga, o el cliente quiere visitar o señar), deriva al vendedor con un resumen. El sistema le avisa al cliente que sigue un vendedor por el mismo chat.
6. El gerente carga el valor de la tasación. Si el cliente vuelve a preguntar, el agente informa el valor vigente.
7. El vendedor registra la seña: la unidad pasa a señado y deja de ofrecerse.
8. El vendedor carga 08, transferencia o patentamiento y la entrega. La operación queda en **Vendido** y la unidad, vendida.

### 7.2 Arquitectura `[CONFIRMADO]`

| Pieza | Tecnología |
|---|---|
| Aplicación web y API | Next.js 16 (App Router), React 19, TypeScript, Tailwind 4 |
| Base de datos | Supabase (Postgres) con aislamiento por organización (RLS) en cada tabla |
| Procesos de fondo | Workers que leen una tabla de eventos (`event_log`) y un programador de tareas |
| WhatsApp | WAHA Plus (motor NOWEB) o API oficial de Meta |
| Redes sociales | Zernio como intermediario |
| IA | Proveedor y modelo elegibles desde la interfaz (IA › Proveedores). DeepSeek está en el catálogo (migración `0342_catalogo_deepseek`). AutoVenta no fija Anthropic en código nuevo. |
| Herramientas del agente | Expuestas por MCP (el CRM entero puede operarse como herramientas para agentes) |
| Despliegue | Imágenes Docker publicadas por el CI para arm64 en cada commit de `main` (etiqueta `sha-<commit>`), que el servidor descarga sin compilar y puede revertir |

### 7.3 Multiempresa `[CONFIRMADO]`

Una instalación de AutoVenta atiende a varias agencias. Cada agencia es una **organización** con datos aislados por la base de datos: un vendedor de una agencia no puede ver nada de otra. El operador las crea desde Admin › Tenants › Nueva con nombre y correo; nacen sin cobro configurado, en español, en pesos y con la hora de Argentina.

### 7.4 Restricción de costos `[CONFIRMADO]`

`AUTOVENTA.md` fija un stack barato: una Mac como servidor, Vercel y Supabase en plan gratuito, DeepSeek por API cuando haga falta un modelo, sin servicios pagos ni gastos grandes, y siempre estimando el peor escenario. Cualquier propuesta técnica o comercial que sume costos fijos tiene que justificarse contra esa regla.

---

## 8. Modelo de negocio

| Tema | Estado |
|---|---|
| Quién opera el software | El equipo de AutoVenta, en un servidor propio, con una organización por agencia. `[INFERIDO]` del flujo de alta y del despliegue en un único servidor arm64. |
| Precio y planes | No definido en el repositorio. `[PENDIENTE]` |
| Cobro | El núcleo heredado trae cobro por Stripe o Asaas para revendedores, pero el alta de AutoVenta crea clientes sin plan ni cobro. Asaas y Stripe no están pensados para Argentina. `[PENDIENTE]` elegir medio de cobro local. |
| Licencia | MIT, conservando el copyright del proyecto original. `[CONFIRMADO]` |
| Costo de IA por agencia | El núcleo tiene presupuesto de IA por organización (IA › Uso y presupuesto). `[CONFIRMADO]` que existe; `[PENDIENTE]` cuánto cuesta una agencia típica por mes. |

El modelo del proyecto original (venta de servidores con un socio de hosting y autoinstalación por el cliente) **no** aplica a AutoVenta. `[INFERIDO]`

---

## 9. Lo que AutoVenta no hace (no prometerlo)

Todo `[CONFIRMADO]` por el código o por el prompt del agente.

- **No cotiza financiación.** No tiene tasas, cuotas, anticipos mínimos ni bonificaciones cargados, y el agente tiene prohibido informarlos.
- **No aprueba créditos** ni dice que alguien califica.
- **No tasa usados con IA.** El valor siempre lo pone un gerente o administrador.
- **No registra señas desde el agente.** No existe la herramienta.
- **No promete fechas de entrega.** La herramienta del agente ni siquiera devuelve la fecha.
- **No confirma visitas ni test drives desde el prompt de concesionaria**: el agente anota el día preferido y deriva. La agenda del núcleo existe, pero el prompt actual le dice al agente que no la tiene cargada.
- **No convierte pesos a dólares** ni al revés.
- **No se conecta directo con Instagram o Facebook**: pasa por un intermediario.
- **No publica en portales** (Mercado Libre, Marketplace, deRuedas, etc.) ni sincroniza stock con ellos.
- **No integra con sistemas de terminales ni factura.**
- **No actualiza agentes viejos solo**: las herramientas nuevas se activan a mano o recreando el agente.

---

## 10. Inconsistencias y riesgos conocidos

| # | Tema | Detalle | Qué hacer |
|---|---|---|---|
| R1 | Canal del agente | El objetivo es IA en Instagram y Messenger y WhatsApp atendido por personas, pero el prompt dice "Atendés por WhatsApp". | Ajustar el prompt o el objetivo antes de vender el canal. |
| R2 | Agenda | La página de inicio dice que, con Google Calendar conectado, el sistema crea y cambia turnos; el prompt de concesionaria le dice al agente que no tiene agenda. | Decidir si el agente agenda visitas y alinear prompt y página. |
| R3 | Privacidad | La página cita la Ley 25.326, pero el andamiaje de datos personales (pedidos de datos, anonimización, plazos) viene de la LGPD brasileña. | Revisar plazos y textos contra la ley argentina antes de afirmar cumplimiento. |
| R4 | Organizaciones viejas | Las creadas antes del fork siguen con el embudo "Pedidos" y prompts sin las herramientas nuevas. | Correr la función de siembra y recrear o editar el agente. |
| R5 | Dependencia de Zernio | Instagram y Facebook dependen de un tercero. | Medir costo y estabilidad; la conexión directa requiere desarrollo propio. |
| R6 | Desfase con el original | El fork va 25 versiones atrás del original (v1.121.0 contra v1.146.0). | La sincronización por versión está propuesta y sin decidir. |
| R7 | Servidor único | Todo corre en una Mac arm64. | Planificar copia de seguridad y qué pasa si esa máquina se apaga. |

---

## 11. Mensajes comerciales seguros

Frases que se pueden usar porque están respaldadas por el producto. Están en el tono de la marca: español rioplatense, voseo, directo.

- "Tu agente responde al instante con el stock real de tu agencia: precio, kilómetros y disponibilidad."
- "Solo ofrece lo que está disponible; una unidad señada deja de ofrecerse sola."
- "Junta los datos del usado y le pide la tasación a tu equipo. El valor siempre lo pone una persona."
- "Cuando la consulta está lista, se la pasa al vendedor con un resumen de todo lo que averiguó."
- "Cada operación en un embudo pensado para autos, de la primera consulta a la seña y la entrega."
- "Seña, 08, transferencia o patentamiento y entrega, registrados en la misma operación."
- "En pesos o en dólares, en español y con la hora de Argentina."

Frases que **no** se deben usar: "cotiza tu financiación", "tasa tu usado al instante", "agenda test drives automáticamente", "publica tu stock en Mercado Libre", "cumple con la ley de datos" sin la revisión de R3.

### Objeciones probables y respuesta honesta `[INFERIDO]`

| Objeción | Respuesta respaldada |
|---|---|
| "La IA le va a decir cualquier cosa al cliente." | El agente solo da precios del stock cargado, no pone valor al usado, no aprueba créditos ni promete entregas, y deriva ante cualquier duda. Se puede probar primero con números de prueba antes de abrirlo a todos. |
| "Mis vendedores no van a usar otro sistema." | Las pantallas están en español, sin términos técnicos, y el vendedor recibe la consulta ya ordenada. |
| "Ya uso WhatsApp Business." | AutoVenta suma el stock, el embudo, la tasación y la seña alrededor de la misma conversación, con varios vendedores en el mismo número. |
| "¿Y si el stock cambia en el día?" | El agente avisa que un vendedor confirma la disponibilidad antes de una visita o una seña. |

---

## 12. Resumen en formato de datos

```yaml
producto: AutoVenta
categoria: CRM con agente de IA para concesionarias
mercado: Argentina
base_tecnica: fork de DeskcommCRM v1.121.0 (MIT)
cliente_ideal: concesionarias y agencias de autos chicas o medianas, 0 km y usados
canales:
  whatsapp: [WAHA por QR, API oficial de Meta]
  instagram: via Zernio
  facebook_messenger: via Zernio
ia_por_canal: configurable por conexion (abierta o solo prueba)
embudo_ventas: [Consulta nueva, Respondida, Calificando, Visita o test drive agendado, Tasación y negociación, Señado, Vendido, Perdido]
estados_de_unidad: [disponible, reservado, señado, vendido]
monedas: [ARS, USD]
agente_puede:
  - responder con el stock disponible y su precio cargado
  - calificar (auto buscado, forma de pago, usado, plazo, localidad, visita)
  - anotar datos del usado en la operacion
  - pedir y consultar la tasacion
  - consultar estado de seña y tramites
  - mover la operacion por 7 de las 8 etapas
  - derivar a un vendedor con resumen
agente_no_puede:
  - poner valor a un usado
  - registrar o anular una seña
  - informar financiacion ni aprobar creditos
  - prometer fecha de entrega
  - confirmar visitas o test drives (prompt actual)
decisiones_humanas: [valor de tasacion, seña, anulacion de seña, entrega, precios fuera del catalogo]
precio_del_servicio: PENDIENTE
medio_de_cobro: PENDIENTE
restriccion_de_costos: stack barato, servidor propio arm64, planes gratuitos, DeepSeek disponible
riesgos_abiertos: [prompt dice WhatsApp vs objetivo IA en redes, agenda en landing vs prompt, privacidad basada en LGPD, dependencia de Zernio, desfase con upstream, servidor unico]
```

---

## 13. Dónde verificar cada cosa en el repositorio

| Tema | Archivo |
|---|---|
| Reglas del fork y precedencia | `AUTOVENTA.md` |
| Notas de cada cambio | `.changes/autoventa-*.md` |
| Embudo, ficha, moneda, tasación, seña | `supabase/migrations/*_990[1-5]_autoventa_*.sql` |
| Prompt del agente | `lib/onboarding/prompt-de-concesionaria.ts` |
| Provincias y rubros del onboarding | `lib/onboarding/datos-de-concesionaria.ts` |
| Herramientas de tasación y cierre | `lib/mcp/tools/autoventa.ts`, `lib/autoventa/` |
| Textos de la página pública | `lib/i18n/autoventa-publico.ts` |
| IA por canal | `components/connections/ChannelAiAccess.tsx` |
| Conexiones de redes sociales | `lib/channels/social/porta.ts` |
| Menú y pantallas | `lib/navigation/catalogo.ts` |
| Visión del proyecto original | `VISION.md` (describe DeskcommCRM, no AutoVenta) |
