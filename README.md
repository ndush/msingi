# MSINGI

Construction site and project management for Kenyan and East African contractors. The daily site log is the heartbeat: everything else is an input to it or a report from it. Blueprint v1.0 is the source of truth for scope.

## Layout

```
apps/web      Office web app (React 18, Vite, Tailwind v4, TanStack Query)
apps/mobile   Field app (Expo / React Native): offline log, attendance, photos, reports, stores
packages/shared  Zod schemas, roles, permission matrix + policy, i18n (en/sw), error codes, Spring API adapter
packages/ui      Design tokens, Tailwind theme, logo, core components, Storybook
docs/         ARCHITECTURE, DECISIONS, THREAT_MODEL, SPRING_API, api/ (Spring OpenAPI)
```

The API is the Spring Boot server, which lives in its own repository (`docs/SPRING_API.md`).

## Run locally

Needs Node 20.11+, pnpm 9 (`corepack enable`) and a reachable Spring API.

```sh
pnpm install
pnpm --filter @msingi/shared build
echo 'VITE_API_PROXY=http://137.184.142.102:8077' > apps/web/.env.local   # or your Spring server
pnpm dev                           # web on :5173, proxies /api to the Spring server
pnpm --filter @msingi/ui storybook
pnpm --filter @msingi/mobile dev   # Expo; set EXPO_PUBLIC_API_URL to reach the API from a phone
```

## Test

```sh
pnpm test     # unit tests, plus contract tests of request bodies against docs/api/spring-openapi.json
pnpm typecheck && pnpm lint
```

End to end against a live Spring server (adds data; uses the eight test roles, `+254710560191` to `…198`):

```sh
pnpm --filter @msingi/shared build
PW='<test password>' node scripts/spring-e2e.mjs Test   # Test = project name; API=… to point elsewhere
```

Commits follow Conventional Commits (enforced by commitlint via Husky).
# msingi
