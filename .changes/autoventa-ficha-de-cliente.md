---
impacto: nada_mudou
secao: adicionado
titulo: Ficha de la agencia en Configuración
---

En Configuración › Ficha de la agencia quedan juntos los datos que definen a la agencia: marca (color de acento, tipografías, tono y palabras que se usan y que no), negocio (zona de venta, dirección, horarios, qué vende, tipos de unidad y rango de precios orientativo), canales (Instagram, Facebook, el WhatsApp que atiende la IA y quién recibe las derivaciones), contenido (pilares, formatos, publicaciones por semana, llamado a la acción y quién aprueba) y pauta (inversión mensual, costo máximo por conversación, frecuencia máxima y a quién le llega el reporte). Arriba se ve qué falta para el contenido, el catálogo web, el asistente de IA y la pauta. El logo y el color principal se muestran desde Marca, con un enlace para cambiarlos ahí. Todos los miembros ven la ficha; solo un gerente o un administrador la edita, y cada cambio queda en la auditoría. Una agencia nueva arranca con la ficha vacía. Para cargarla de una vez está `scripts/autoventa/cargar-ficha.ts <org> <archivo.json>`, con el formato en `scripts/autoventa/ejemplo-ficha.json`. Esta versión todavía no cambia lo que hace el asistente de IA: los datos los van a usar las fases de contenido, catálogo, alta y pauta.
