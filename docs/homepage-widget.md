# Integración con Homepage

Homepage soporta un widget **Custom API** que consume un endpoint JSON.

Alejandría expondrá (a partir de M7):

```
GET /api/stats
```

Respuesta:

```json
{
  "books": 1600,
  "authors": 700,
  "categories": 120,
  "series": 90,
  "recentlyAdded": []
}
```

Ejemplo de configuración del widget en Homepage:

```yaml
- Biblioteca:
    widget:
      type: customapi
      url: http://<ip-del-lxc>/api/stats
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

> El endpoint definitivo, la autenticación (si aplica) y los campos exactos se
> fijarán en M7.
