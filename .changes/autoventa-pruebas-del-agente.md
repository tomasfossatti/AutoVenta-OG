---
impacto: nada_mudou
secao: adicionado
titulo: Pruebas del asistente de IA antes de cambiarle las instrucciones
---

Quien desarrolla AutoVenta puede probar el asistente de IA con un comando (`pnpm autoventa:probar-agente`) antes de publicar un cambio en sus instrucciones. Le manda conversaciones de prueba a una agencia inventada en la computadora local, controla cada respuesta con reglas (no inventar precios, no valuar usados, no prometer créditos ni fechas, pasar la conversación cuando corresponde, agendar la visita) y deja un informe con lo que falló, el costo real y qué empeoró o mejoró respecto de la corrida anterior. No manda mensajes a nadie, no corre contra producción y no cambia nada de lo que ven las agencias.
