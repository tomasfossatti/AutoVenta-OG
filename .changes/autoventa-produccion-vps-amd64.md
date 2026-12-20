---
impacto: nada_mudou
secao: alterado
titulo: Producción en VPS amd64, WAHA 2026.11.1 y defaults de AutoVenta en el instalador
---

- `publish-image.yml` construye imágenes `amd64` en push a `main` para la VPS de producción (las tags `v*` siguen saliendo en `amd64` + `arm64`).
- WAHA por defecto pasa a `2026.11.1` (`latest-2026.11.1` / `noweb-arm-2026.11.1`), resolviendo el error `Connection Failure` de `2026.7.2` al generar el QR.
- `install-single-server.sh` e `install.sh` usan `APP_NAME=AutoVenta` y `APP_LOCALE=es` por defecto.
