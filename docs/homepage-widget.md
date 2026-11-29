# Integración con Homepage

Homepage puede consumir Alejandría con el widget **Custom API**.

## Endpoint

```
GET /api/stats
```

Es **público** (solo lectura) y no requiere sesión. Respuesta:

```json
{
  "books": 1600,
  "authors": 700,
  "categories": 120,
  "series": 90,
  "recentlyAdded": [
    {
      "id": "…",
      "title": "La máquina del tiempo",
      "subtitle": null,
      "authors": [{ "author": { "id": "…", "name": "H. G. Wells" }, "role": "AUTHOR" }],
      "series": { "id": "…", "name": "Clásicos", "index": 1 },
      "coverUrl": "/media/covers/…-sm.webp"
    }
  ]
}
```

`recentlyAdded` devuelve los 5 últimos libros importados.

## Configuración en Homepage

```yaml
- Alejandría:
    icon: http://<ip-del-lxc>/icon-512.png
    widget:
      type: customapi
      url: http://<ip-del-lxc>/api/stats
      method: GET
      refreshInterval: 60000
      mappings:
        - field: books
          label: Libros
          format: number
        - field: authors
          label: Autores
          format: number
        - field: categories
          label: Categorías
          format: number
        - field: series
          label: Series
          format: number
```

Homepage consulta el endpoint desde su backend, por lo que no hace falta CORS.
Si cambias el puerto o publicas la app detrás de otro host, ajusta `url`.

## Icono

El icono del servicio puede servirse directamente desde Alejandría:

```yaml
icon: http://<ip-del-lxc>/icon-512.png
```

Si Homepage usa el tema oscuro, hay una variante transparente basada en el logo
oscuro:

```yaml
icon: http://<ip-del-lxc>/icon-dark-512.png
```

También puedes copiar `apps/web/static/icon-512.png` o
`apps/web/static/icon-dark-512.png` al directorio `/app/public/icons/` de
Homepage y referenciarlo con `/icons/alejandria.png` o
`/icons/alejandria-dark.png`. La opción local evita problemas de contenido mixto
si Homepage usa HTTPS y Alejandría HTTP; en ese caso, reinicia Homepage después
de copiar el archivo.

La pestaña del navegador de Alejandría usa `favicon.svg` (con alternativas PNG).
Esto es independiente del icono del servicio en Homepage.
