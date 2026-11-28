# AGENTS.md

## Project

Alejandría is a self-hosted personal ePub library. The repository is a pnpm
monorepo:

- `apps/api`: NestJS + Prisma + MariaDB API.
- `apps/web`: SvelteKit SPA + Vite frontend, rendered with `ssr = false`.
- `packages/shared`: shared TypeScript types and DTO contracts.
- `deploy`, `docs`: LXC deployment, architecture, themes and Homepage docs.

User-facing copy is Spanish. Code, identifiers and API field names are mostly
English. The project is MIT licensed; visual assets are documented in
`ASSETS.md`.

## Setup and commands

```bash
pnpm install
cp .env.example .env
pnpm db:up        # MariaDB 11 on localhost:3307
pnpm dev          # builds shared, then API + web in parallel
pnpm dev:api
pnpm dev:web
```

Validation before finishing a change:

```bash
pnpm format:check
pnpm typecheck
pnpm lint
pnpm build
```

Useful database commands:

```bash
pnpm prisma:generate
pnpm prisma:migrate
pnpm --filter @alejandria/api prisma:deploy
```

After changing `packages/shared`, build it before relying on API typechecking:

```bash
pnpm --filter @alejandria/shared build
```

Dev ports: web `5173`, API `3000`, MariaDB `3307`. Vite proxies `/api` and
`/media` to the API.

## Architecture

- API routes live under `/api`; admin endpoints require `ADMIN`.
- Session auth uses an HttpOnly JWT cookie. Public catalog reads are anonymous;
  EPUB reading/download, shelves and reading progress require a session.
- Prisma schema: `apps/api/prisma/schema.prisma`. Do not edit already-applied
  migrations; create a new migration.
- Storage layout is Calibre-compatible: `LIBRARY_DIR/<Autor>/<Título>/` with
  EPUB, `metadata.opf` and optional `cover.jpg`.
- Import watcher and rescan add books; normalization can move EPUBs and
  sidecars. These file-changing paths can rewrite or move existing data.
- `@alejandria/shared` is compiled to `dist`; API and web import the package
  exports rather than source files.
- The web app is a static SPA. Routes live under `apps/web/src/routes`; global
  styles are in `apps/web/src/app.css`.
- Visual themes and generated assets live in `apps/web/static/themes/`.
- Open Library ISBN lookup is proxied by the API
  (`GET /api/admin/books/:id/isbn-candidates`); do not call it directly from the
  browser.
- Playwright MCP is configured in `.opencode/opencode.json` for interactive UI
  verification.

## Conventions

- Use Svelte 5 runes (`$state`, `$derived`, `$effect`, `$props`) and existing
  component patterns.
- Keep global styling in `app.css`; follow existing CSS variables and responsive
  breakpoints.
- Use the shared `ConfirmDialog`/`askConfirm` system for actions that modify
  EPUBs, sidecars or existing folders. EPUB rewrites and normalization require
  the acknowledgement checkbox.
- Terminology: **Categorías** for Thema classifications, **Etiquetas** for
  tags/subjects, **Apariencia** for visual themes, **Fondo** for the reader
  palette. Do not call categories “Temas” or “Colecciones”.
- Keep admin UI consistent with the card-tabs pattern used by Categorías and
  Calidad de datos.
- Preserve the existing Spanish copy style unless the task explicitly changes
  terminology.
- Do not add comments unless they explain non-obvious behavior.

## Safety and repository hygiene

- Never commit `.env`, `storage/`, library EPUBs, generated covers or user data.
  Only `.env.example` belongs in Git.
- Default credentials in the repo are development-only; never present them as
  production values.
- Do not log secrets, tokens, cookies or personal data.
- Backups are required before modifying existing EPUB files.
- The public repository contains AI-generated visual assets. Keep SynthID and
  provenance notes intact; do not claim the images are human-made.
- Check `git status` and `git diff` before committing. Do not commit generated
  build output.

## Verification

- There is no committed end-to-end test suite. Use the configured Playwright MCP
  or temporary Playwright scripts for UI flows.
- Prefer real HTTP checks against the API for new endpoints, using an authenticated
  admin session when required.
- For Svelte changes, verify desktop and mobile layouts when the change affects
  layout or navigation.
- For API/storage changes, verify database state and filesystem effects, and
  remember that quality-data writes regenerate `metadata.opf`.
