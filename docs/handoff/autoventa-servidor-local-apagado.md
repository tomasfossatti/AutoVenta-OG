# Servidor local de AutoVenta en la Mac: apagado el 13/12/2026

> Nota de traspaso para quien retome el trabajo (persona o IA). Describe qué se apagó, por qué y cómo volver a encenderlo. El script y los `.plist` viven en la Mac del dueño, no en este repositorio.

## Estado al 13/12/2026, 23:40 (hora de Argentina)

El servidor local de AutoVenta quedó **apagado a propósito**. Mientras siga así:

- no hay link público de la app ni de Supabase (los túneles de `cloudflared` están caídos);
- los contenedores de Supabase local no se levantan solos;
- Docker Desktop ya no se reabre por su cuenta.

Un cliente que entre al link público de la app va a encontrar el servicio caído. Antes de prometer una demo o una prueba, hay que volver a encenderlo (ver más abajo).

## Por qué se apagó

Docker Desktop se reabría solo a los 2 o 3 minutos de cerrarlo. La causa era `servidor.sh`, que arranca con:

```bash
open -ga Docker >/dev/null 2>&1 || true   # línea 41
```

Ese script lo carga el agente de launchd `com.tomas.autoventa.servidor` (el `.plist` apunta a `/bin/bash servidor.sh`), y el proceso volvía a aparecer a los pocos minutos de cerrarlo. No se leyó el `.plist` completo, así que no se confirmó si usa `KeepAlive`; lo seguro es que cada arranque abre Docker. El dueño quería cerrar Docker, y era imposible mientras el servidor estuviera activo.

## Qué hace `servidor.sh` (según las líneas que se leyeron)

Ruta en la Mac: `/Users/tomas/AutoVenta/servidor/servidor.sh`

1. Abre Docker y espera hasta 5 minutos a que `docker info` responda; si no responde, termina con error.
2. Arranca los contenedores de Supabase local que quedaron detenidos (`name=_deskcomm-crm`, `status=exited`). Si no existen contenedores, corre `scripts/local-supabase.sh start`.
3. Levanta el stack de `docker-compose.local.yml` y el contenedor `autoventa-borda-supabase`.
4. Abre dos túneles de `cloudflared`: uno a `http://127.0.0.1:3000` (app) y otro a `http://127.0.0.1:54380` (Supabase, vía Caddy y kong).
5. Escribe las URLs públicas en `LINK.txt`, actualiza `NEXT_PUBLIC_SUPABASE_URL` con la URL del túnel de Supabase y comprueba cada tanto que el link público responda (el log lleva la cuenta de fallas sobre 3; no se leyó qué hace al llegar a 3).

Con esto, **AutoVenta depende de que Docker esté abierto**. No se puede tener el servidor activo y Docker cerrado.

## Qué se ejecutó para apagarlo

```bash
launchctl bootout gui/$(id -u)/com.tomas.autoventa.servidor
pkill -f servidor.sh
pkill cloudflared
```

El `bootout` terminó sin errores. Después el dueño cerró Docker Desktop desde la ballena de la barra de menú (Quit Docker Desktop).

## Qué NO se tocó

`~/Library/LaunchAgents/com.tomas.autoventa.backup.plist` sigue cargado. Es la tarea programada de backup. No se revisó si su script usa Docker (por ejemplo, un volcado dentro del contenedor de Supabase). Si Docker vuelve a abrirse con el servidor apagado, este es el primer sospechoso:

```bash
grep -i docker $(grep -o '/Users/[^<]*\.sh' ~/Library/LaunchAgents/com.tomas.autoventa.backup.plist)
```

## Cómo volver a encenderlo

```bash
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.tomas.autoventa.servidor.plist
```

Eso abre Docker, levanta Supabase y vuelve a crear los túneles. Tras reiniciar sesión en la Mac, el `.plist` vuelve a cargarse solo (por eso, si lo que se quiere es dejarlo apagado de forma permanente, hay que desactivarlo con `launchctl disable gui/$(id -u)/com.tomas.autoventa.servidor` además del `bootout`).

Para saber en qué estado está:

```bash
launchctl list | grep autoventa      # ¿está cargado?
pgrep -fl servidor.sh                # ¿está corriendo?
pgrep -fl cloudflared                # ¿hay túneles?
```

## Qué debe hacer una IA que retome esto

- No volver a cargar el `.plist` ni correr `servidor.sh` sin que el dueño lo pida: apagarlo fue decisión suya.
- No proponer servicios pagos para reemplazarlo. Sigue vigente la regla de costos de `AUTOVENTA.md`: stack barato, la Mac como servidor.
- Si el dueño quiere Docker oculto en vez de cerrado, no hace falta apagar nada: alcanza con desmarcar "Open Docker Dashboard when Docker Desktop starts" en Docker Desktop > Settings > General.
