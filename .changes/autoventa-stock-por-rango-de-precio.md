---
impacto: capacidade_nova
secao: adicionado
titulo: El agente busca el stock por rango de precio
---

La búsqueda de stock del agente acepta un precio mínimo, un precio máximo y la moneda (pesos o dólares), con o sin el nombre del auto. Así puede recomendar una unidad disponible dentro del presupuesto del cliente, por ejemplo en un seguimiento con IA que diga "ofrecele algo en el rango de precio que buscaba". Sin nombre, las unidades salen ordenadas de la más cercana a la más lejana del rango. Las unidades reservadas, señadas o vendidas no se ofrecen aunque entren en el rango, y las que tienen precio en la otra moneda quedan afuera porque no se convierten. Cuando no hay nada en ese rango, el agente recibe la indicación de no ofrecer otra cosa como si entrara y de preguntarle al cliente si puede moverse del presupuesto. No hace falta tocar la configuración: el agente ya puede usarlo, y para pedírselo alcanza con mencionarlo en el prompt o en la instrucción del paso de seguimiento.
