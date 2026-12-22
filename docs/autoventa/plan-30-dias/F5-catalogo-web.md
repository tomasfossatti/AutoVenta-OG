# F5 · Catálogo web de cada agencia

## Objetivo

Que cada agencia tenga una página pública con su stock disponible, sus colores y un botón que lleva al WhatsApp que atiende la IA, sin armar nada a mano.

## Revisar antes de construir

- Las rutas públicas (`app/(public)`) y `lib/auth/public-paths.ts`: una ruta nueva sin entrada ahí queda detrás del login.
- `catalog_products` y `catalog_vehicle_details`: solo se muestran unidades activas con estado `disponible`.
- Las fotos del stock en Storage y cómo se firman las URLs. Revisado el 21/12: el bucket `catalog-photos` es privado (migración 0390), así que hace falta un proxy de imágenes con caché que sirva solo fotos de unidades disponibles de catálogos publicados.
- `catalog-feed-sync`, por si alguna agencia ya publica un feed.

## Qué construir

1. Ruta pública `/c/[slug]` con la lista del stock disponible, filtros simples (marca, año, precio, 0 km o usado) y una página por unidad con fotos, ficha y botón de WhatsApp con un mensaje precargado que nombra la unidad.
2. Colores, logo, dirección, horarios y redes salen de la ficha (F1).
3. Etiquetas Open Graph para que el link se vea bien al compartirlo por WhatsApp, y una página que se pueda indexar.
4. Caché con revalidación cuando cambia el stock, para no ir a la base en cada visita.
5. Un interruptor en la ficha para publicar u ocultar el catálogo.

## Fuera de alcance

- Dominio propio por agencia.
- Formularios de contacto distintos del botón de WhatsApp.

## Criterios de aceptación

- Una unidad que pasa a señada o vendida desaparece del catálogo en menos de cinco minutos.
- La página carga rápido en un celular con 4G (medido con Lighthouse en modo celular) y no expone datos internos (costos, notas, tasaciones, señas).
- El link compartido por WhatsApp muestra foto y título.
- Una organización no puede ver ni mostrar el stock de otra.

## Necesita de Tomás

Decidir si el catálogo vive en `autoventacrm.com/c/<agencia>` (opción sin costo) o en otro dominio.
