# Apariencia y temas visuales

La apariencia de Alejandría tiene dos temas visuales iniciales:

| ID      | Nombre | Logo                     | Fondo                           | Hero                      |
| ------- | ------ | ------------------------ | ------------------------------- | ------------------------- |
| `light` | Claro  | `/themes/light/logo.svg` | `/themes/light/background.webp` | `/themes/light/hero.webp` |
| `dark`  | Oscuro | `/themes/dark/logo.svg`  | `/themes/dark/background.webp`  | `/themes/dark/hero.webp`  |

El tema **Claro** es el valor por defecto. La preferencia de cada usuario se
guarda en la columna `users.theme` y se expone en `SessionUser.theme`.

## Dónde se guardan los assets

Los recursos estáticos viven en:

```text
apps/web/static/themes/
  light/
    logo.svg
    background.webp
    hero.webp
  dark/
    logo.svg
    background.webp
    hero.webp
```

Cada tema incluye ya su `background.webp` (1376×768). El fondo se aplica al
`body`, detrás de las superficies opacas de la interfaz, con `cover`, sin repetir
y fijo en escritorio (en móvil pasa a scroll). Si se sustituye, hay que mantener
la ruta indicada en `apps/web/src/lib/app-themes.ts` (`backgroundImage`).

Cada tema usa su propia imagen de hero (`themes/<id>/hero.webp`), definida con
`heroImage` en el registro. Se aplica con `cover` y un degradado oscuro para
mantener legible el texto.

Los `logo.png` de origen se han eliminado; los `logo.svg` son ahora la fuente que usa la aplicación.

## Formatos recomendados

### Logo

- Formato preferido: **SVG** con fondo transparente y `viewBox` cuadrado
  (recomendado `0 0 512 512` o `0 0 64 64`).
- Alternativa: **PNG** transparente de 512×512 px.
- Se muestra a 38×38 px en la cabecera; conviene que tenga un pequeño margen
  interno y contraste suficiente sobre el color de la cabecera de su tema.
- Nombre estable: `logo.svg`. Si se usa PNG, hay que cambiar la ruta en el registro.

### Fondo

- Formatos: **WebP** recomendado; AVIF, JPEG o PNG como alternativa.
- Tamaño: 1920×1080 o 2560×1440 px.
- Peso recomendado: menos de 500 KB.
- Sin texto ni detalles importantes en el centro: la interfaz y las tarjetas
  cubren parte de la imagen.
- Nombre estable: `background.webp` (o `background.jpg`/`background.png` si se
  ajusta la ruta).

### Imagen del hero

- Formato: **WebP** recomendado; AVIF, JPEG o PNG como alternativa.
- Tamaño: 1600×700 o 1920×800 px, horizontal.
- Conviene que sea una imagen oscura o con una zona izquierda despejada: el
  texto del hero es claro y lleva un degradado oscuro encima.
- Nombre recomendado: `hero.webp` dentro de la carpeta del tema.

## Cómo se generaron los SVG actuales

Los `logo.svg` actuales se generaron a partir de los PNG originales eliminando el
fondo, separando los planos de color (azul/blanco y dorado) y trazando cada plano
por separado con `potrace`. Los PNG de origen ya no forman parte del proyecto.

Para rehacerlos o vectorizar un logo nuevo:

1. Abrir el PNG y eliminar el fondo (dejarlo transparente).
2. Separar los colores en capas: un plano para el edificio y otro para los
   detalles dorados.
3. Trazar cada capa con una herramienta de vectorización: **Inkscape**
   (`Trayecto → Trazar mapa de bits`), **potrace**, Illustrator o Vector Magic.
4. Unir los trazados en un único SVG y ajustar el `viewBox` al contenido.
5. Probar el resultado a 38×38 px sobre el fondo real de su tema.

Paleta de referencia de los logos actuales: azul `#18365e`, blanco `#ffffff` y
dorado `#c8a830`.

## Icono de pestaña y Homepage

- **Pestaña del navegador**: `apps/web/static/favicon.svg`, con
  `favicon-32.png` y `apple-touch-icon.png` como alternativas para navegadores
  que no usan SVG. Se basan en el logo del tema **Claro** con fondo transparente
  y se enlazan desde `apps/web/src/app.html`.
- **Icono para Homepage**: `apps/web/static/icon.svg`, `icon-192.png` y
  `icon-512.png`. Parte del logo del tema **Claro** y tiene el fondo transparente.
- **Icono para Homepage con fondo oscuro**: `apps/web/static/icon-dark.svg` y
  `icon-dark-512.png`, basados en el logo del tema **Oscuro** y con fondo
  transparente.

En Homepage se puede usar directamente una URL:

```yaml
icon: http://<ip-del-lxc>/icon-512.png
```

Para el tema oscuro de Homepage:

```yaml
icon: http://<ip-del-lxc>/icon-dark-512.png
```

O copiar `icon-512.png` o `icon-dark-512.png` al directorio de iconos de Homepage
(`/app/public/icons/`) y referenciarlo localmente:

```yaml
icon: /icons/alejandria.png
```

La opción local es preferible si Homepage se sirve por HTTPS y Alejandría por
HTTP, para evitar contenido mixto. Homepage necesita reiniciarse al añadir
iconos locales.

## Dónde se define cada tema

- **Registro de temas**: `apps/web/src/lib/app-themes.ts` (id, nombre,
  descripción, logo, fondo y hero).
- **Variables CSS**: `apps/web/src/app.css`.
  - `:root` contiene el tema claro por defecto.
  - `[data-theme='dark']` sobrescribe las variables del tema oscuro.
- **Persistencia**: `PATCH /api/auth/preferences` con `{ "theme": "light" }` o
  `{ "theme": "dark" }`.
- **Preferencia local**: `localStorage['alejandria-theme']`, usada para aplicar
  el tema antes del primer render y evitar parpadeos.
- **Selector**: `/cuenta` → **Apariencia**.

## Añadir un tema nuevo

1. Añadir el identificador a `THEME_IDS` en `packages/shared/src/index.ts`.
2. Crear la carpeta `apps/web/static/themes/<id>/` con su `logo.svg`.
3. Añadir la entrada correspondiente en `APP_THEMES`
   (`apps/web/src/lib/app-themes.ts`).
4. Añadir el bloque `[data-theme='<id>']` con todas las variables en
   `apps/web/src/app.css`.
5. Añadir `background.webp` y `hero.webp`, y configurar `backgroundImage` y
   `heroImage` en el registro.
6. Probar el cambio en `/cuenta` y la persistencia tras recargar.
