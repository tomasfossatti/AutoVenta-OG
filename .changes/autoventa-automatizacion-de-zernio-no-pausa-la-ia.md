---
impacto: nada_mudou
secao: corrigido
titulo: El privado de una automatización de comentarios de Zernio ya no pausa la IA
---

Cuando una automatización de Zernio contesta un comentario con un mensaje privado ("comment to DM") en Instagram o Facebook, el CRM lo tomaba como si una persona hubiera respondido desde el celular y silenciaba la IA de esa conversación durante una hora, justo cuando el cliente contesta el privado. Ahora el CRM lee quién mandó el mensaje (`sentVia`): las automatizaciones, secuencias y flujos de Zernio no pausan la IA, y la respuesta de una persona (desde el celular o desde el panel de Zernio) la sigue pausando como antes. Además, los avisos de Instagram y Facebook vuelven a guardarse en el respaldo de avisos (`webhook_events_log`), que los rechazaba.
