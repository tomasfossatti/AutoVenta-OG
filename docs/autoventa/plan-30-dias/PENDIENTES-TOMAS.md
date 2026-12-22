# Lo que Claude Code no puede hacer solo

Todo lo de esta lista lo resuelve Tomás (o su socio). Lo marcado **bloquea** frena la fase hasta que esté. Ninguna clave ni dato de agencia se pega en el repo: se carga en `.env.local` (que git ignora), en la pantalla de la app o se le pasa a Claude Code en el chat.

## Antes de arrancar (bloquea todo)

- [x] **Docker Desktop instalado y abierto en la Mac.** El entorno local levanta Supabase, WAHA y Redis en Docker y ocupa varios GB de disco.
- [x] **El repo clonado en la Mac** y Claude Code abierto en esa carpeta. La instalación de dependencias y el entorno local (`pnpm local:up`) los hace Claude Code con el prompt 0.
- [x] **Sesión iniciada en GitHub desde la terminal** (`gh auth login`), para que Claude Code pueda abrir los pull requests. Si `gh` no está instalado, Claude Code lo instala y vos solo hacés el login.
- [x] **Copiar los archivos de este kit al repo** (la carpeta `docs/autoventa/plan-30-dias/` y `.claude/commands/autoventa-fase.md`) y commitearlos en `main`, o pedirme que abra el pull request.
- [x] **Confirmar `01-alcance.md`**: confirmado el 21/12/2026, con las decisiones anotadas ahí.
- [x] **Decidir si el repo pasa a privado.** Decidido: sí.
- [ ] **Resolver los costos de GitHub antes de pasarlo a privado.** Con la cuenta gratuita, un repo privado tiene 2.000 minutos de Actions por mes, y cada corrida del CI de un pull request consume unos 100 minutos (más la publicación de imágenes). Además, las reglas de protección de rama (el ruleset de `main`) no se aplican en repos privados de cuentas gratuitas. GitHub Pro cuesta 4 USD por mes y da 3.000 minutos y las reglas. Revisar también que la VPS pueda seguir bajando las imágenes de `ghcr.io` si el paquete pasa a privado.

## Semana 1

F0 · Visitas
- [ ] Texto final del recordatorio de 30 minutos.
- [ ] Escanear el QR de un WhatsApp de prueba en el entorno local para ver llegar el recordatorio.

F1 · Ficha de cliente
- [x] **Datos de marca de AutoVenta**: anotados en `00-contexto.md`, logo en `docs/brand/`.
- [ ] Datos de una agencia en prueba para cargar su ficha: logo, colores, zona de venta, dirección, horarios, Instagram, Facebook, número de la IA, quién recibe las derivaciones y en qué horario.

F2 · Pruebas del agente
- [ ] **Acceso a conversaciones reales**, de una de dos formas: darle a Claude Code acceso de solo lectura a la base de producción por un túnel SSH (lo arma con vos), o exportar entre 30 y 50 conversaciones desde el Inbox. Las anonimiza antes de que nada llegue al repo.
- [ ] Una hora con tu socio para revisar los borradores de casos y decidir qué es una buena respuesta en los dudosos.

## Semana 2

F3 · Calendario de contenido
- [ ] **Clave de API de DeepSeek** para el entorno local (en producción ya está).
- [ ] **Pilares de contenido y frecuencia** de AutoVenta y de la agencia en prueba.
- [ ] Revisar el tono de los primeros dos calendarios y marcar qué no suena a ustedes.

F4 · Piezas y publicación
- [ ] **Clave de API de Zernio** con permiso de publicación.
- [ ] **Instagram de AutoVenta y de la agencia en prueba conectados en Zernio.** El dueño de cada cuenta hace el login con Meta. La cuenta tiene que ser Business o Creator.
- [ ] Confirmar el costo de Zernio. Según su web, es gratis hasta 2 cuentas sociales y después 6 USD por cuenta por mes entre la 1 y la 10. Peor escenario con 3 agencias (Instagram y Facebook cada una) más AutoVenta: 7 cuentas, unos 42 USD por mes, si todavía no lo están pagando por el Inbox.

## Semana 3

F5 · Catálogo web
- [ ] Decidir la dirección del catálogo: `autoventacrm.com/c/<agencia>` (sin costo) u otro dominio.

F6 · Alta unificada
- [ ] Juego completo de datos de una agencia (real o de prueba) para la prueba de F9.

F7 · Edición de reels
- [ ] **La carpeta del toolkit de edición** (sonidos, tipografías, guía de motion) copiada a la Mac donde corre Claude Code.
- [ ] Un video crudo grabado en una agencia.

## Semana 4

F8 · Pauta
- [ ] **Cuenta publicitaria de Meta de cada agencia conectada en AutoVenta.** La agencia tiene que darles acceso en su Business Manager.
- [ ] **Umbrales** definidos con tu socio: costo por conversación máximo, frecuencia máxima, inversión mensual por agencia.
- [ ] A quién se manda el reporte (correo).

F9 · Prueba real
- [ ] Hacer vos el alta de prueba de punta a punta sin ayuda y anotar cuánto tardaste.

## Siempre

- Revisar y mergear cada pull request. Claude Code no mergea ni despliega a producción sin tu OK en ese momento.
- Probar cada pantalla nueva en el celular.
- Grabar los videos en las agencias y aprobar las publicaciones.

## Sobre el límite de uso

El plan de 20 USD de Claude tiene un límite de uso, y este repo es grande (más de 12.000 archivos), así que cada sesión de Claude Code consume bastante. En el peor escenario el límite se agota todos los días y el plan se estira. Para que rinda: una fase por sesión, `/clear` entre fases, y pedir "cambio chico" cuando corresponda (ver `AUTOVENTA.md`). Si aprieta, F7 y el tablero de F9 son lo primero que se corre a febrero.
