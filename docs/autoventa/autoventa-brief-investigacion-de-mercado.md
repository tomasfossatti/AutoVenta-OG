---
documento: Brief para investigación de mercado y benchmark de AutoVenta
destinatario: un modelo de IA con acceso a búsqueda web que va a relevar soluciones similares y comparar AutoVenta contra ellas
idioma: español rioplatense
fecha: 2026-12-13
autosuficiente: sí; no hace falta leer el repositorio ni otro documento para hacer la tarea
etiquetas_de_certeza:
  CONFIRMADO: existe en el producto hoy
  PENDIENTE: no está decidido; la investigación debería ayudar a decidirlo
---

# Brief: investigación de mercado y benchmark de AutoVenta

## 0. Tu tarea

Investigá qué soluciones existen para que concesionarias y agencias de autos atiendan consultas, gestionen interesados y vendan, con foco en **Argentina** y después en el resto de **Latinoamérica**. Compará cada solución con AutoVenta usando los criterios de la sección 6 y entregá el resultado en el formato de la sección 8.

El objetivo de negocio es triple:

1. Saber contra quién compite AutoVenta cuando le habla a una agencia argentina.
2. Encontrar qué funciones son estándar en el rubro y AutoVenta no tiene, y cuáles tiene AutoVenta que los demás no.
3. Tener referencias de precio, porque el precio de AutoVenta todavía no está definido.

Antes de buscar, leé las secciones 1 a 5: describen AutoVenta con el nivel de detalle necesario para comparar función contra función.

---

## 1. Qué es AutoVenta

AutoVenta es un CRM con un agente de IA para concesionarias y agencias de autos de Argentina. El agente atiende las consultas que llegan por WhatsApp, Instagram y Facebook Messenger, responde con el stock real de la agencia, califica al interesado, junta los datos del usado que quiere entregar en parte de pago y le pasa la conversación a un vendedor cuando la consulta está lista para cerrar. Los vendedores siguen cada operación en un embudo pensado para autos, desde la primera consulta hasta la seña y la entrega.

- Etapa del producto: en desarrollo activo; las primeras agencias con las que se armó son de Neuquén. Sin precio público.
- Idioma y mercado: solo Argentina, todo en español con voseo, precios en pesos o dólares.
- Base técnica: derivado de un CRM open source brasileño (DeskcommCRM, licencia MIT), adaptado al rubro automotor.
- Forma de entrega: servicio en la nube operado por el equipo de AutoVenta; cada agencia tiene su espacio con datos aislados.

Frase de la página de inicio:

> El agente de IA que atiende el WhatsApp de tu concesionaria con tu stock real, junta los datos del usado para la tasación y le pasa al vendedor la consulta lista para cerrar.

---

## 2. Para quién es y qué problema resuelve

**Cliente objetivo:** concesionarias y agencias de autos chicas o medianas de Argentina, de 0 km, usados o ambos, donde el dueño y los vendedores no tienen perfil técnico. Suelen recibir consultas a partir de publicaciones en Instagram, Facebook Marketplace o Mercado Libre.

**Dolores que AutoVenta apunta a resolver** (hipótesis del equipo, todavía sin validar con entrevistas):

| # | Dolor |
|---|---|
| D1 | Las consultas llegan a cualquier hora y, si nadie contesta rápido, el interesado se va a otra agencia. |
| D2 | Muchos mensajes son vagos ("precio?", "sigue disponible?") y el vendedor pierde tiempo averiguando de qué auto hablan. |
| D3 | Se ofrecen unidades ya señadas o vendidas, o se dan precios viejos. |
| D4 | El valor del usado del cliente se tira "a ojo" en el chat y después la agencia no lo sostiene. |
| D5 | El seguimiento vive en la cabeza del vendedor o en una planilla; si el vendedor se va, se pierde la cartera. |
| D6 | Señas, comprobantes y papeles (08, transferencia, patentamiento) sin registro ordenado; riesgo de reservar dos veces la misma unidad. |
| D7 | Las herramientas disponibles están pensadas para otro país o para cualquier rubro: en inglés o portugués, en otra moneda, con campos que no sirven para autos. |
| D8 | La agencia paga publicidad y no sabe qué anuncio le trajo cada venta. |

Parte de la investigación es comprobar si los competidores atacan estos mismos dolores y si aparecen dolores que esta lista no tiene.

---

## 3. Qué hace AutoVenta hoy `[CONFIRMADO]`

### Agente de IA
- Responde al instante en los canales donde la agencia lo habilita (la IA se prende o se apaga por canal, y se puede probar primero solo con números de prueba).
- Antes de hablar de una unidad la busca en el stock; solo ofrece las disponibles, con el precio cargado y en su moneda.
- Califica durante la charla: qué auto busca, cómo piensa pagar (contado, financiación, prendario, plan de ahorro), si entrega un usado, para cuándo lo necesita, desde dónde escribe y si quiere visitar la agencia.
- Anota los datos del usado del cliente y pide la tasación al equipo. Solo informa un valor de tasación vigente cargado por una persona.
- Consulta el estado de la seña y de los trámites para responderle al cliente, sin dar montos ni fechas de entrega.
- Mueve la operación por el embudo.
- Deriva a un vendedor con un resumen de lo averiguado. Frases como "quiero hablar con una persona" derivan en el acto.
- Proveedor de IA elegible desde la interfaz, con opciones de bajo costo.

### Stock
- Ficha por unidad: estado (disponible, reservado, señado, vendido), 0 km o usado, modelo, versión, año, kilómetros, combustible, transmisión, color, precio en pesos o dólares.
- Carga manual o por planilla.

### Embudo de ventas
- Ocho etapas: Consulta nueva, Respondida, Calificando, Visita o test drive agendado, Tasación y negociación, Señado, Vendido y Perdido.
- Tablero tipo kanban para los vendedores.

### Usado y tasación
- Datos del usado del cliente: marca, modelo, versión, año, km, combustible, transmisión, color, cantidad de dueños, estado y fotos.
- Pedido de tasación, valor cargado por un gerente con vencimiento (7 días por defecto), aceptación o rechazo del cliente e historial de retasaciones.

### Seña y cierre
- Registro de seña con monto, moneda, fecha, comprobante y unidad reservada; la unidad pasa sola a señada y deja de ofrecerse.
- Una unidad no puede tener dos señas vigentes; solo un gerente anula, con motivo.
- Patente, formulario 08, transferencia o patentamiento, fecha y registro de entrega.

### Resto de la plataforma
- Bandeja de conversaciones compartida por varios vendedores, en tiempo real.
- Contactos, tareas, agenda (con Google Calendar opcional), respuestas rápidas, campañas, seguimientos automáticos, base de conocimiento para el agente.
- Métricas de desempeño y meta de ventas; conexión con Meta Ads y Google Ads para devolver al anuncio las ventas que trajo.
- Papeles de usuario (vendedor, gerente, administrador), auditoría de cambios, verificación en dos pasos opcional.
- Canales: WhatsApp por QR (WAHA) o por la API oficial de Meta; Instagram y Messenger a través de un intermediario.

---

## 4. Qué NO hace AutoVenta hoy `[CONFIRMADO]`

Usalo para detectar funciones que la competencia sí tenga.

- No cotiza financiación ni simula cuotas, y no se conecta con bancos, financieras ni planes de ahorro.
- No aprueba ni preevalúa créditos.
- No tasa usados de forma automática (ni con IA ni con tablas de precios de referencia).
- No publica el stock en portales (Mercado Libre, Facebook Marketplace, deRuedas, Autocosmos u otros) ni sincroniza con ellos.
- No tiene sitio web de stock para la agencia.
- No integra con sistemas de gestión de concesionarias de terminales (DMS), posventa ni taller.
- No factura.
- No agenda visitas ni test drives desde el agente; el agente anota el horario preferido y deriva.

---

## 5. Diferenciales que AutoVenta cree tener (validar contra el mercado)

1. Agente de IA que opera el CRM (busca stock, anota datos, mueve el embudo), además de responder mensajes.
2. Límites duros para la IA en todo lo que involucra plata: el valor del usado y la seña siempre los decide una persona.
3. Flujo completo del rubro en un solo lugar: consulta, usado, tasación, seña, papeles y entrega.
4. Hecho para Argentina: español rioplatense, pesos y dólares con convención local, terminología del rubro (08, prendario, plan de ahorro, patentamiento).
5. Pensado para agencias chicas, sin conocimientos técnicos.
6. Costo operativo bajo, lo que permitiría un precio accesible.

Si encontrás competidores que ya ofrecen alguno de estos puntos, decilo explícitamente: un diferencial que otros también tienen deja de ser diferencial.

---

## 6. Qué buscar

### 6.1 Categorías de competidores

Cubrí las cinco. Para cada una, buscá primero en Argentina, después en Latinoamérica y, solo como referencia de funciones, en Estados Unidos o Europa.

| Categoría | Qué es | Por qué importa |
|---|---|---|
| A. CRM específico para concesionarias | Software de gestión de interesados y ventas hecho para el rubro automotor. | Competencia directa. |
| B. Bots o agentes de IA para concesionarias | Asistentes de WhatsApp o redes que responden consultas de autos. | Competencia directa del agente. |
| C. CRM o plataformas de atención por WhatsApp genéricas | Herramientas multirrubro con bandeja compartida, embudos y bots, muy usadas en LatAm. | Alternativa que la agencia ya puede estar usando. |
| D. Herramientas de portales y publicación | Servicios de portales de autos o de Mercado Libre que incluyen gestión de consultas o de stock. | Pueden absorber parte de lo que hace AutoVenta. |
| E. Sustitutos informales | WhatsApp Business, planillas, grupos, un empleado que contesta. | Es la competencia más común en una agencia chica. Describila con lo que se pueda encontrar (encuestas, notas, foros). |

### 6.2 Términos de búsqueda sugeridos

Combiná y variá; no te limites a estos.

- "CRM para concesionarias", "CRM para agencias de autos", "software para agencias de autos usados", "sistema de gestión para concesionarias Argentina"
- "bot de WhatsApp para concesionarias", "inteligencia artificial para concesionarias", "asistente virtual agencia de autos", "chatbot venta de autos"
- "CRM automotriz", "CRM para concesionarios" (México, Chile, Colombia, España)
- "dealer CRM", "automotive CRM AI", "car dealership AI chatbot WhatsApp"
- "gestión de stock de usados", "software de tasación de usados", "publicar stock en Mercado Libre autos"

### 6.3 Candidatos a verificar

Nombres que aparecen asociados al rubro. **No asumas que existen ni lo que hacen**: verificá cada uno con su sitio oficial y descartalo si no corresponde.

- Rubro automotor en LatAm: Tecnom, soluciones de los portales deRuedas y Autocosmos, herramientas de Mercado Libre para concesionarias.
- Genéricos usados en LatAm: Kommo, HubSpot, Zoho CRM, Clientify, Leadsales, Wati, ManyChat.
- Referencias internacionales del rubro: VinSolutions, DealerSocket, CDK Global, Salesforce Automotive Cloud, y startups de agentes de IA para concesionarias.

---

## 7. Qué relevar de cada competidor

Para cada solución, completá estos campos. Si un dato no aparece en fuentes públicas, escribí `sin dato` y no lo estimes.

| Campo | Detalle |
|---|---|
| Nombre y URL oficial | |
| Categoría | A, B, C, D o E |
| País de origen y países donde opera | ¿Tiene clientes en Argentina? |
| Cliente objetivo | Tamaño de agencia, 0 km o usados, concesionarias oficiales o agencias multimarca |
| Canales | WhatsApp (API oficial o no oficial), Instagram, Facebook, web, teléfono, email |
| IA | ¿Tiene agente que responde solo? ¿Consulta stock? ¿Califica? ¿Deriva a humano? ¿Qué límites declara? |
| Stock | ¿Gestiona unidades? ¿Estados? ¿Importa? ¿Publica en portales? |
| Usado y tasación | ¿Registra el usado del cliente? ¿Tasa? ¿Cómo? |
| Financiación | ¿Simula cuotas? ¿Se integra con financieras? |
| Seña y papeles | ¿Registra reservas, señas, documentación, entrega? |
| Embudo y seguimiento | Etapas, tareas, seguimientos automáticos, métricas |
| Integraciones | Portales, publicidad, DMS, facturación, calendario |
| Idioma y moneda | ¿Español? ¿Pesos argentinos? |
| Precio | Planes, moneda, qué incluye, costo por usuario o por conversación, costo de implementación |
| Prueba gratis o demo | |
| Señales de tracción | Clientes citados, cantidad de agencias, reseñas, presencia en redes |
| Fortalezas frente a AutoVenta | |
| Debilidades frente a AutoVenta | |
| Fuentes | URL de cada dato, con fecha de consulta |

---

## 8. Formato de entrega

Entregá un documento en markdown con estas secciones, en este orden:

1. **Resumen ejecutivo** (máximo 10 líneas): cómo está el mercado, quiénes son los 3 a 5 competidores más relevantes para una agencia argentina chica y dónde queda AutoVenta.
2. **Mapa del mercado**: competidores agrupados por categoría (A a E), con una línea por cada uno.
3. **Tabla comparativa principal**: filas = criterios de la sección 7 (resumidos), columnas = AutoVenta y los 5 a 8 competidores más relevantes. Usá `sí`, `no`, `parcial` o `sin dato`.
4. **Fichas de competidores**: una por solución relevante, con todos los campos de la sección 7.
5. **Precios de referencia**: tabla con plan, precio, moneda, unidad de cobro y fecha. Convertí a dólares solo si indicás el tipo de cambio y la fecha usados.
6. **Funciones estándar del rubro que AutoVenta no tiene**, ordenadas por cuántos competidores las ofrecen.
7. **Diferenciales de AutoVenta que se confirman y los que no** (contra la lista de la sección 5).
8. **Dolores del cliente**: cuáles de la sección 2 aparecen confirmados en el mercado (mensajes de venta de competidores, reseñas, notas) y cuáles nuevos encontraste.
9. **Recomendaciones**: posicionamiento, rango de precio sugerido con su razonamiento, y las tres funciones que más conviene sumar.
10. **Fuentes**: lista completa de URLs con fecha.

---

## 9. Reglas de la investigación

- Cada dato de un competidor lleva su fuente. Sin fuente, no va.
- No inventes precios, cantidades de clientes ni funciones. Ante la duda, `sin dato`.
- Distinguí lo que el competidor **afirma** en su web de lo que comprobaste en una demo, documentación o reseña.
- Indicá la fecha de cada precio; en Argentina los precios cambian rápido.
- Diferenciá precios en pesos, en dólares y con o sin impuestos.
- Si un competidor solo opera fuera de Argentina, igual puede servir como referencia de funciones; marcalo así.
- No compares AutoVenta con funciones que la sección 4 dice que no tiene como si las tuviera.
- Si encontrás algo que contradice las hipótesis de este brief (por ejemplo, que el dolor D4 no le importa a nadie), decilo: es tan útil como confirmarlas.
