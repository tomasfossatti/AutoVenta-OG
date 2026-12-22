# Plan de 30 días: estandarizar AutoVenta

Plan del 21 de diciembre de 2026 al 19 de enero de 2027. Claude Code lo construye fase por fase en este repo, y Tomás revisa, prueba y mergea.

## Objetivo

Al 19 de enero se cumplen tres condiciones:

1. Una agencia nueva pasa del formulario de alta a tener agente, catálogo web y primer calendario de contenido con no más de medio día de trabajo humano.
2. Revisar el contenido semanal de cada agencia lleva menos de una hora.
3. Sumar una agencia no requiere tocar código.

## Cómo se usa

1. Tomás completa lo que dice `PENDIENTES-TOMAS.md` en la sección "Antes de arrancar".
2. En Claude Code, dentro de la carpeta del repo, pega el prompt 0 de `PROMPTS.md`. Claude Code revisa el entorno y el plan contra el código y reporta diferencias sin escribir código.
3. Después corre cada fase con `/autoventa-fase F0`, `/autoventa-fase F1` y así, en el orden de la tabla. Cada fase empieza en modo plan, espera el OK de Tomás y termina en un pull request.

## Fases

| Fase | Semana | Qué entrega | Depende de |
|---|---|---|---|
| F0 | 1 | Visitas: el agente agenda en la agenda propia y manda un recordatorio 30 minutos antes | — |
| F1 | 1 | Ficha de cliente: los datos de marca y de negocio de cada agencia en un solo lugar | — |
| F2 | 1 | Set de conversaciones de prueba del agente y un comando que lo corre | F0 |
| F3 | 2 | Calendario de contenido semanal generado por IA, con aprobación | F1 |
| F4 | 2 | Piezas automáticas por unidad nueva y publicación en Instagram por Zernio | F1, F3 |
| F5 | 3 | Catálogo web público de cada agencia, armado desde el stock | F1 |
| F6 | 3 | Alta unificada: un formulario que deja todo andando | F0, F1, F3, F5 |
| F7 | 3 | Edición de reels en la Mac, con la marca de cada agencia | F1 |
| F8 | 4 | Reporte de pauta tres veces por semana | F1 |
| F9 | 4 | Tablero por agencia y prueba real de alta | todas |

Si el límite de uso de Claude aprieta, F7 y la parte de tablero de F9 son las primeras en correrse.

## Reglas para Claude Code

- Manda `AUTOVENTA.md` y, después, `CLAUDE.md`. Este plan no las reemplaza: migraciones `99NN` con su reversión, código nuevo en `lib/autoventa/`, `hooks/autoventa/` y `components/autoventa/`, nota en `.changes/autoventa-*.md` por cada cambio de producto, y la verificación que corresponda.
- Una rama por fase (`autoventa/f1-ficha-de-cliente`) y un pull request al terminar. Nada se mergea con el CI en rojo.
- Antes de construir, buscar si ya existe. Este repo es grande y muchas piezas están hechas: cada fase lista lo que hay que revisar primero.
- No tocar producción (la VPS `autoventacrm.com`) ni la base real sin que Tomás lo pida en ese momento.
- El repo es público en GitHub. No commitear datos de agencias, conversaciones reales, teléfonos, claves ni condiciones comerciales. Esos datos viven en la base o en archivos ignorados por git.
- Modelos de IA: elegirlos por el catálogo y la configuración que ya existen. No dejar un proveedor fijo en código nuevo.
- Costos: stack barato. No sumar servicios pagos sin consultarlo, y estimar siempre el peor escenario.
- Interfaz para una agencia chica: español con voseo, sin términos técnicos.
