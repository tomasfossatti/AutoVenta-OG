/**
 * Navegación del celular en AutoVenta: el Inbox y, para quien revisa, Contenido.
 *
 * En el teléfono el vendedor contesta conversaciones; el resto del sistema
 * (embudo, agenda, métricas, configuración) se usa en la computadora. Por eso,
 * debajo de `md` (768px), el menú ☰ muestra únicamente estas pantallas: Inbox;
 * Contenido, que solo ven gerentes y administradores (se graba con el celular en
 * la mano, F3); y las dos de "Tu cuenta" que hacen falta para recibir los avisos
 * con la app cerrada.
 *
 * Esto esconde puertas, no bloquea direcciones: un link a un lead o a la agenda
 * (por ejemplo, desde una notificación) sigue abriendo la pantalla. Los
 * permisos no cambian; quien decide qué puede ver cada rol sigue siendo
 * `destinosDaInterface()`, y acá solo se filtra lo que esa función ya devolvió.
 */
export const DESTINOS_DEL_CELULAR = [
  "/app/inbox",
  "/app/contenido",
  "/app/settings/notifications",
  "/app/settings/aplicativo",
] as const;

export type DestinoDelCelular = (typeof DESTINOS_DEL_CELULAR)[number];

/** Los destinos del celular que esta persona puede ver, en el orden de arriba. */
export function destinosDelCelular(
  visibles: readonly { readonly href: string }[],
): DestinoDelCelular[] {
  const permitidos = new Set(visibles.map((d) => d.href));
  return DESTINOS_DEL_CELULAR.filter((href) => permitidos.has(href));
}
