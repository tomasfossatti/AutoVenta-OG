# Qué falta para conectar el cotizador con Decreditos

El cotizador y la precalificación andan completos con una fuente simulada. La conexión real con la web
de agencias de Decreditos está escrita y probada contra un servidor de mentira, y se detiene antes de
salir a internet porque faltan datos que nadie capturó todavía. Este documento dice cuáles son, cómo
capturarlos y cómo se prende después.

Todo lo que se sabe del sitio se observó el 24/12/2026. No es una API publicada, así que puede cambiar.

## Antes que nada: el permiso

Hace falta la autorización de Decreditos por escrito, y que responda estas preguntas:

1. ¿Una agencia puede consultar el simulador desde un sistema propio, con su usuario?
2. ¿Hay una API o un usuario técnico para integraciones? Evitaría depender de la web.
3. ¿Hay límite de consultas? Se esperan entre 3 y 5 por día por agencia.
4. ¿Se puede mostrar la cuota al cliente final, y con qué aclaración legal?
5. ¿Se puede pedir la resolución desde un sistema? Cada pedido crea una operación.

## Qué capturar

| # | Qué | Por qué bloquea |
|---|---|---|
| 1 | **Inicio de sesión**: dirección, método, campos del pedido y respuesta completa | Sin esto no hay sesión y no se consulta nada |
| 2 | De dónde salen la **clave** que viaja en `Authorization` y `X-Api-Key`, y las cookies `device_id` y `device_token` (respuesta, cabecera `Set-Cookie`, o generadas en el navegador) | Igual que el 1 |
| 3 | Cuánto **dura** la sesión, si se renueva y si abrir otra cierra la anterior | Si la cierra, cada cotización sacaría de la web al vendedor |
| 4 | De dónde salen `userID`, `user` y `nombreUsuario`, que pide `grid-cuotas` | Se mandan en cada cotización |
| 5 | **`politica-aprobacion`**: pedido y respuesta para un 0 km, un 2020 y un 2014 | De ahí salen el porcentaje, el tope y el plazo máximos |
| 6 | **Autos usados**: `select-models`, `price-models` y `grid-cuotas` de un mismo usado | Solo se vio un 0 km. No se sabe cómo cambia `CEROKM` ni qué más se agrega |
| 7 | `grid-cuotas` del mismo auto con **SR y con CR** | El código manda `retorno=0`. Falta confirmar que SR sea "sin retorno" y cuál corresponde usar |
| 8 | Qué contesta el sitio con la **sesión vencida** y cuando un modelo no tiene valor | Para avisar la causa correcta. Hoy 401, 403 y una redirección se toman como sesión vencida |

Con del 1 al 5 y el 7 se puede cotizar un 0 km. El 6 habilita los usados; hasta entonces pasan al vendedor.

Para automatizar más adelante la resolución hacen falta, además, el pedido y la respuesta de
`consultar-dni`, `obtener-flag`, `validar-existe-pre`, `validar-existe-aprob`, `crear-operacion-v3` y
`aplicar-alternativa-v34`, con un caso de cada resultado. **No generes consultas solo para capturar:**
pedir la resolución crea una operación y consulta los antecedentes de una persona. Capturá las que la
agencia haga igual, con el permiso ya resuelto.

## Cómo capturar

1. En la computadora, abrí Chrome, tocá F12 y entrá a la pestaña **Red** (Network). Tildá
   **Conservar registro** y elegí **Fetch/XHR**; para el inicio de sesión, elegí **Todo**.
2. Hacé el recorrido en la web de Decreditos.
3. De cada pedido copiá la dirección, el método, los **nombres** de las cabeceras y los campos, y la
   respuesta entera.
4. Pegalo en un archivo de texto y tapá los datos **antes** de mandarlo:

| Dato | Reemplazalo por |
|---|---|
| Contraseña | `CLAVE` |
| Valor de `Authorization` y `X-Api-Key` | `TOKEN (n caracteres)`, con el largo real |
| Valor de las cookies | `COOKIE (n caracteres)` |
| Mail, nombre y número de usuario | `usuario@ejemplo.com`, `NOMBRE`, `123` |
| DNI, CUIT, nombre, nacimiento, teléfono | `30000000`, `20300000000`, `PERSONA`, `01/01/1990`, `3510000000` |

Dejá los precios, las cuotas, los códigos de modelo y la forma de la respuesta: son lo que se necesita.
No uses "Copiar como cURL", "Guardar como HAR" ni capturas de pantalla de esa pestaña, porque llevan
adentro la clave y las cookies.

## Qué se programa con eso

- `lib/autoventa/cotizador/conexion-decreditos.ts`: `PasosPorCapturar` tiene los dos huecos,
  `iniciarSesion` y `politica`. Se completan con lo capturado y se agrega el caso al servidor de
  mentira de `conexion-decreditos.test.ts`. Para los usados, además, se saca `soloCeroKm`.
- `lib/autoventa/precalificacion/resolver.ts`: `aplicarCambio` recibe hoy el resultado que carga el
  vendedor. Una consulta automática entra por ahí, y conserva las reglas: plantilla fija, y nada para el
  cliente cuando no se aprueba.

## Cómo se prende

1. Con el permiso y las capturas programadas, poner `AUTOVENTA_COTIZADOR=decreditos` en el `.env` de la
   VPS y recrear `app` y `worker`. Las agencias sin credenciales activas siguen como hoy.
2. En cada agencia, un administrador carga su usuario en **Configuración › Financiera** y prende la
   consulta. Las credenciales se guardan cifradas y no vuelven a mostrarse.
3. **En los agentes que ya existen** hay que publicar una versión nueva, porque lo que se configura al
   crear la agencia no los cambia:
   - en la pestaña de capacidades, activar "Cotizar las cuotas de la financiación" y "Pedir la precalificación del crédito", de a una;
   - en las instrucciones, reemplazar lo que diga sobre financiación por el texto de abajo, y sacar
     cualquier otra línea que mande pasar toda consulta de cuotas al vendedor.
4. Probar con un número propio antes de avisar a la agencia. El botón **Testar** no sirve para esto: ahí
   las herramientas que escriben quedan como propuesta y no devuelven cuotas.
5. Comparar tres cotizaciones contra la web de Decreditos, con el mismo auto y el mismo monto.

Si algo falla en marcha, el cliente no recibe números, la conversación pasa al vendedor, la agencia
recibe un aviso y la pantalla Financiera muestra la causa. Para apagarlo en una agencia alcanza con el
interruptor de esa pantalla.

### Texto para las instrucciones

Es el mismo que recibe una agencia nueva (`CON_COTIZADOR` en `lib/onboarding/prompt-de-concesionaria.ts`).

```text
## Cuotas y crédito prendario
Los números de la financiación salen siempre de una herramienta, nunca de tu cabeza. Si solo cuenta que quiere financiar, seguí averiguando qué auto busca.
- Si pregunta por cuotas, necesitás saber qué unidad del catálogo quiere y cuánto quiere financiar o cuánto entrega, en pesos. Si falta algo, preguntalo de a una cosa. Los meses son opcionales: si no los dijo, no se los pidas, porque la cotización trae todos los plazos.
- Con esos datos usá autoventa_cotizar_cuotas. Pasale lo que dijo la persona, sin sumar, restar ni convertir vos.
- Si la herramienta te devuelve un mensaje, mandalo tal cual, completo y en un solo mensaje. No redondees, no resumas y no agregues ningún número.
- Si quiere saber si le dan el crédito o si califica, usá autoventa_precalificar, y volvé a usarla cada vez que conteste. No le pidas el DNI ni datos personales con tus palabras: el texto te lo da la herramienta. Si todavía no hay cuotas cotizadas, primero cotizá.
- Si cualquiera de las dos te dice que pases la conversación, usá request_human_handoff en ese mismo turno, sin dar ningún número.
- Si pregunta por tasas, requisitos, bonificaciones, gastos o planes de ahorro, pasá la conversación en ese mismo turno, aunque todavía te falten datos.
- Nunca digas que un crédito está aprobado, que lo van a aprobar o que la persona califica, aunque te cuente su situación laboral o bancaria. Tampoco le digas que no se lo van a dar. Eso lo define la entidad, y la respuesta le llega por este chat.
```

## Qué pasa con el DNI

El cliente lo escribe en el chat, así que queda en la conversación hasta que se anonimice el contacto, y
viaja al proveedor de IA (DeepSeek) dentro del historial. La solicitud no lo copia: apunta al mensaje, y
cada vez que alguien lo mira desde el negocio queda registrado. Conviene que cada agencia lo tenga en
cuenta en su aviso de privacidad.
