# Alejandría

Gestor de biblioteca personal de ePubs, cliente-servidor.

- **Frontend:** Svelte 5 + SvelteKit (SPA estática) + Vite + TypeScript.
- **Backend:** Node.js + NestJS + Prisma.
- **Base de datos:** MariaDB 11.
- **Visor:** epub.js (cliente).
- **Despliegue:** LXC (Debian/Ubuntu) con systemd + Nginx.

## Estructura

```
alejandria/
├─ apps/
│  ├─ api/          # API REST (NestJS + Prisma)
│  └─ web/          # SPA (SvelteKit)
├─ packages/
│  └─ shared/       # Tipos y DTOs compartidos
├─ deploy/          # systemd, Nginx e instalador LXC
├─ docs/            # Arquitectura e integraciones
├─ docker-compose.dev.yml
└─ pnpm-workspace.yaml
```

## Requisitos

- Node.js >= 20 y pnpm 9 (`corepack enable`)
- Docker (solo para MariaDB en desarrollo)
- Opcional: MariaDB local

## Puesta en marcha (desarrollo)

```bash
# 1. Variables de entorno
cp .env.example .env

# 2. MariaDB de desarrollo
pnpm db:up

# 3. Dependencias
pnpm install

# 4. Cliente Prisma y migraciones
pnpm prisma:generate
pnpm prisma:migrate

# 5. Arrancar API (http://localhost:3000/api) y web (http://localhost:5173)
pnpm dev
```

La web hace proxy de `/api` hacia la API en desarrollo, así que comparten origen.

Comprobación rápida:

```bash
curl http://localhost:3000/api/health
```

## Scripts

| Comando | Descripción |
| --- | --- |
| `pnpm dev` | API y web en modo watch |
| `pnpm build` | Build de todos los paquetes |
| `pnpm lint` | ESLint |
| `pnpm typecheck` | TypeScript + svelte-check |
| `pnpm format` | Prettier |
| `pnpm db:up` / `pnpm db:down` | MariaDB de desarrollo |
| `pnpm prisma:generate` | Genera el cliente Prisma |
| `pnpm prisma:migrate` | Aplica migraciones en desarrollo |

## Despliegue en LXC

```bash
# En el LXC (Debian 12 / Ubuntu 24.04), como root:
git clone <repo> /srv/alejandria/app
sudo /srv/alejandria/app/deploy/install.sh
```

El instalador configura MariaDB, Node, pnpm, compila, instala el servicio
`alejandria-api` con systemd y publica Nginx. Revisa `/srv/alejandria/app/.env`
antes de ejecutar en producción.

## Estado

M0 completado: bootstrap del monorepo, esquema de datos y migración inicial.
Consulta `docs/architecture.md` para el plan por fases.
