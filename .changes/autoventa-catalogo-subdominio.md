---
impacto: capacidade_nova
secao: adicionado
titulo: El catálogo web de cada agencia puede tener su propia dirección, con el nombre de la agencia adelante
---

El catálogo web puede atender en `abba-group-cars.autoventacrm.com` en vez de `autoventacrm.com/catalogo/abba-group-cars`. La tarjeta "Catálogo web" muestra la dirección nueva para copiar, cada auto tiene su link corto en la misma dirección y los links que ya se compartieron llevan a la nueva. En esa dirección solo se ve el catálogo: el ingreso al sistema sigue en la dirección de siempre. El certificado de seguridad se emite solo la primera vez que alguien entra, y únicamente para agencias con el catálogo publicado. Lo activa quien administra el servidor, una sola vez para todas las agencias: un registro DNS `*` que apunte al servidor y `AUTOVENTA_CATALOGO_DOMINIO=autoventacrm.com` en el `.env`. Sin eso, todo sigue como antes.
