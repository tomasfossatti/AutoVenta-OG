# F8 · Reporte de pauta

## Objetivo

Que tres veces por semana llegue un reporte por agencia con cómo va la pauta en Meta, qué se salió de lo aceptable y qué cambio se recomienda, para que el responsable de pauta decida en minutos. El contrato de AutoVenta promete revisar la pauta tres veces por semana.

## Revisar antes de construir

- `lib/plataformas-de-anuncio/meta/insights.ts` y `tabela-de-campanhas.ts`: la lectura de métricas ya existe, verificada contra la API, con sus trampas documentadas en el encabezado del archivo.
- `ad_insights_connections`: cómo se conecta la cuenta publicitaria de cada organización.
- `relatorio-operacao-diario` y `agenda-resumo-do-dia`: crons que ya mandan resúmenes, para reutilizar el envío.

## Qué construir

1. Cron lunes, miércoles y viernes a la mañana (hora de Argentina) que, por organización con cuenta publicitaria conectada, lee los últimos 3 y 7 días por campaña y por anuncio.
2. Comparación con los umbrales de la ficha (F1): costo por conversación, frecuencia, inversión contra lo planeado.
3. Cruce con lo que pasó en AutoVenta: cuántas de esas conversaciones calificaron, cuántas agendaron visita y cuántas llegaron a seña. Esto es lo que Meta no ve.
4. Recomendaciones en texto corto, escritas por el modelo configurado a partir de los números, nunca al revés.
5. Envío al responsable de pauta que figura en la ficha, por correo (Resend en plan gratuito) o por la Central de avisos, y una pantalla con el historial de reportes.

## Fuera de alcance

- Cambiar presupuestos, pausar anuncios o crear campañas. Solo lectura.

## Criterios de aceptación

- Con una cuenta publicitaria de prueba conectada, el reporte sale en el horario y lista campañas, gasto, conversaciones, costo por conversación, visitas agendadas y alertas.
- Una campaña por encima del umbral aparece marcada con la recomendación.
- El código nuevo de F8 no hace ninguna llamada de escritura a la API de Meta. La Conversions API que ya existe (`lib/plataformas-de-anuncio/meta/conversions.ts`) queda fuera de este criterio.
- Costo por reporte medido y anotado.

## Necesita de Tomás

La cuenta publicitaria de cada agencia conectada en AutoVenta, los umbrales definidos con su socio, y a quién se manda el reporte.
