# F1 · Ficha de cliente

## Objetivo

Que todo lo que define a una agencia para el agente, el contenido, el catálogo y la pauta esté en un solo lugar de la base, editable desde una pantalla, y que todas las demás fases lean de ahí en vez de pedir los datos otra vez.

## Revisar antes de construir

- `organizations` (`display_name`, `slug`, `timezone`, `currency`, `settings`, `onboarding_state`) y qué datos ya guarda el onboarding.
- `fn_definir_marca_da_organizacao` (migración `0406_logo_por_tema`): marca por organización que ya existe. Decidir si la ficha la reutiliza para logo y colores o si guarda los suyos, y justificarlo en el plan.
- El prompt con que nace el agente en el onboarding (buscar dónde se arma con la provincia y el rubro): qué datos de la ficha debería tomar.
- `catalog_products` y `catalog_vehicle_details` para no duplicar nada del stock.

## Qué construir

1. Migración `99NN_autoventa_ficha_cliente` (con su reversión) con una tabla 1:1 con `organizations`, RLS de organización y escritura para gerente o administrador. Campos mínimos:
   - Marca: logo (en Storage), color principal, color de acento, tipografía de títulos y de texto, tono de voz en una línea, palabras que se usan y que no.
   - Negocio: zona de venta (lista de localidades), dirección, horarios de atención en texto, qué vende (0 km, usados o ambos), tipos de unidad, rango de precios.
   - Canales: usuario de Instagram, página de Facebook, número de WhatsApp que atiende la IA, nombre y teléfono de quien recibe las derivaciones y su horario.
   - Contenido: pilares (lista), formatos permitidos (reel, post, carrusel, historia), publicaciones por semana, llamado a la acción principal, quién aprueba.
   - Pauta: inversión mensual recomendada, costo por conversación máximo aceptable, frecuencia máxima, a quién se manda el reporte.
   - Estado de completitud calculado (qué falta para que cada fase funcione).
2. Pantalla "Ficha de la agencia" en Configuración, en español y sin jerga, con secciones plegables y un indicador de qué falta completar.
3. Una función de lectura única en `lib/autoventa/ficha.ts`, con tipos y validación Zod, que usan las demás fases. Ninguna otra fase lee la tabla directo.
4. Seed para el cliente cero (AutoVenta) que se corre a mano con los datos que pase Tomás, fuera del repo.

## Fuera de alcance

- Generar el libro de marca. La ficha guarda las decisiones, no las diseña.

## Criterios de aceptación

- Una organización nueva tiene ficha vacía y la pantalla muestra qué falta.
- Una persona sin rol de gerente puede leer la ficha y no puede editarla.
- El test de aislamiento entre dos organizaciones pasa para la tabla nueva.
- `lib/autoventa/ficha.ts` devuelve la ficha validada o un error claro de qué campo falta.
- Nota `.changes/autoventa-ficha-de-cliente.md`.

## Necesita de Tomás

Los datos de marca y de negocio de AutoVenta y de una agencia en prueba para cargar y probar (ver `PENDIENTES-TOMAS.md`).
