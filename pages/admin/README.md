# user-center-pages

Admin frontend for `euler-service-auth`. Build artifacts are deployed into the parent Spring Boot project under `src/main/resources/static/assets/admin` and `src/main/resources/templates/admin`, where the entry page is rendered by Thymeleaf.

The console follows a **dual-stack** architecture built on the shared `@euler-ui/*` UI packages:

- **`@euler-ui/console-kit` + `@euler-ui/nova`** own the shell and shared admin building blocks: `ConsoleShell` (sidebar, breadcrumb, dropdown menus, avatar / skeleton / tooltip), `DataTable`, `FilterPanel`, `DetailLayout`, `InfoDescriptions`, `AntdAppRoute`, `tableLayout`, and `createConsoleI18n`. Components ship as precompiled ESM, `.d.ts` declarations, and self-loading CSS — no local shadcn source tree or custom Vite plugin is required.
- **Ant Design 6** owns the feature pages: user management, user detail, and OAuth2 client management.

Splitting responsibilities this way lets the shell benefit from `@euler-ui/nova`'s modern aesthetics while feature pages keep antd's rich, business-oriented widgets (Table with server-side pagination, Descriptions, Popconfirm, Modal, complex Form validation, etc.). The antd `<App>` context (message / modal holders) is scoped to the business route tree only via `AntdAppRoute`, so its unlayered global rules never leak onto the console chrome.

## Tech Stack

- React 19 + React Router 8 (`createBrowserRouter` + `RouterProvider`)
- TypeScript 5 (strict) — the whole source tree is `.ts` / `.tsx`; there is no ESLint setup (`npm run lint` runs `tsc --noEmit`)
- Vite 8 (build / dev server)
- `@euler-ui/core`, `@euler-ui/nova`, `@euler-ui/console-kit` (precompiled public design-system primitives and console shell from npm)
- Tailwind CSS v4 (for this app's own layout utilities, mapped to `@euler-ui/core` public theme tokens)
- Ant Design 6 + `@ant-design/icons` 6 (feature pages only)
- `lucide-react` icons + app-specific custom icons built via `createIcon` from `@euler-ui/core/icons` (`src/icons/`)
- `i18next` 26 + `react-i18next` 17 (bootstrapped via `createConsoleI18n` from `@euler-ui/console-kit/i18n`)

## Requirements

- Node.js >= 22.22.0 (required by `react-router` 8 and `vite` 8)
- npm >= 10

## Install

```bash
npm ci      # recommended for reproducible builds matching package-lock.json
# or during local dependency updates:
npm install
```

## Development

Start the Vite dev server (defaults to http://localhost:5173):

```bash
npm run dev
```

> `index.html` contains Thymeleaf expressions (e.g. `th:text="${euler.ctx.__SITE_NAME}"`) which only resolve when the page is rendered by the Spring Boot service. The dev server is intended for component-level debugging; without a real backend the `/user` and `/_csrf` requests will fail, the sidebar footer falls back to a static placeholder and the site name falls back to `"User Center"` — this is expected in dev. The app is served under the `/admin/console` router basename, so open http://localhost:5173/admin/console.

## Lint

Type-checks the entire tree via `tsc --noEmit` (there is no separate ESLint setup):

```bash
npm run lint
```

## Build

```bash
npm run build
```

`npm run build` runs `tsc -b` (type-check) followed by `vite build`. Output is emitted to `dist/`:

- `dist/index.html` — entry page with Thymeleaf placeholders preserved
- `dist/assets/admin/` — bundled JS / CSS / static resources

## Deploy to Spring Boot resources

A helper script [`build.sh`](./build.sh) can be executed from any working directory to install dependencies from `package-lock.json`, build the app, and copy the output into the parent Spring Boot project:

```bash
./pages/admin/build.sh
# or from pages/admin:
./build.sh
```

The script switches into `pages/admin`, runs `npm ci && npm run build`, clears only `../../src/main/resources/static/assets/admin` and `../../src/main/resources/templates/admin` (leaving the sibling `entrance` app untouched), and copies `dist/assets/admin` and `dist/index.html` into place.

To bundle against an unpublished sibling `euler-ui` checkout during local debugging (without touching `package.json` dependencies or `package-lock.json`), opt in explicitly via `EULER_UI_LOCAL=1`:

```bash
EULER_UI_LOCAL=1 ./pages/admin/build.sh
```

> Assets are emitted with absolute `/assets/admin/…` paths (no Vite `base` override) because the built `index.html` is served by Spring as a Thymeleaf template while `dist/assets/admin` is copied into the static root; a relative `base: './'` would resolve against the `/admin/console` route and 404.

## Project Layout

```
pages/admin/
├── src/
│   ├── admin/                     # Business feature pages (antd + @euler-ui/console-kit)
│   │   ├── User.tsx               # user list + create/reset/enable/disable/delete
│   │   ├── UserDetail.tsx         # user identities + authorities
│   │   ├── OAuth2Client.tsx       # OAuth2 client list
│   │   └── _shared/
│   │       └── api.ts             # apiGet / apiPost / apiPut / apiDelete + extractApiError (CSRF)
│   ├── icons/                     # App-specific custom icons via @euler-ui/core/icons
│   │   ├── brand.tsx              # Brand (Euler Project spiral-shell mark)
│   │   ├── shield-lock.tsx        # ShieldLock (shield outline + padlock)
│   │   ├── shield-oauth.tsx       # ShieldOAuth (shield outline + inner "A")
│   │   └── index.ts               # barrel export
│   ├── i18n/                      # Internationalization bootstrap
│   │   ├── index.ts               # createConsoleI18n wrapper + re-exports
│   │   └── locales/               # zh-Hans.json, en.json
│   ├── layout/                    # App-specific console shell wiring
│   │   ├── ConsoleLayout.tsx      # configures ConsoleShell from @euler-ui/console-kit/layout
│   │   └── LogoutConfirmModal.tsx # @euler-ui/nova AlertDialog hosting the CSRF logout <form>
│   ├── assets/                    # Static assets
│   ├── index.css                  # App Tailwind v4 entry + public theme token mappings
│   ├── main.tsx                   # ReactDOM entry (mounts RouterProvider)
│   └── router.tsx                 # createBrowserRouter + route metadata (handle.title)
├── index.html                     # Vite entry template (with Thymeleaf placeholders)
├── tsconfig.json                  # strict TS config (@/* → src/*)
├── tsconfig.node.json             # TS config for vite.config.ts
├── vite.config.ts                 # Vite + React + @tailwindcss/vite + path alias
├── build.sh                       # Reproducible build & copy script (npm ci + npm run build)
└── package.json
```

## Routing

All admin pages are mounted under `/admin/console` (the React Router `basename`) and wrapped by `ConsoleLayout`. Routes are declared in [`src/router.tsx`](./src/router.tsx) via `createBrowserRouter` (required so `useMatches()` returns the route table's `handle` fields) and mounted by [`src/main.tsx`](./src/main.tsx). The business routes are nested under an `AntdAppRoute` element (from `@euler-ui/console-kit/components`) that provides the antd `<App>` context (message / modal holders) without wrapping the console chrome:

| Path (after basename) | Element | `handle.title` |
| --- | --- | --- |
| `/` | Redirect to `users` | — |
| `/users` (index) | `<User/>` | `nav.user` (via parent wrapper) |
| `/users/:userId` | `<UserDetail/>` | `user.detailPage.breadcrumb` |
| `/oauth2/clients` | `<OAuth2Client/>` | `nav.oauth2_client` |

The `users` and `users/:userId` routes are nested under a shared parent Route (with no `element` of its own but with `handle: { title: 'nav.user' }`) so `/users/:userId` naturally contributes both "Users" (link back to list) and "User Detail" (current) to the breadcrumb.

XHR calls from these pages target `/admin/api/**` on the same origin and rely on session + CSRF token; cross-origin access is intentionally not permitted. Public Bearer-only APIs live under `/api/**` and follow a completely separate authentication and CORS policy.

## Console shell (`ConsoleLayout`)

[`src/layout/ConsoleLayout.tsx`](./src/layout/ConsoleLayout.tsx) wires `ConsoleShell` from `@euler-ui/console-kit/layout` with app-specific menu items, brand mark, user fetching (`/user`), `consoleI18n`, and the CSRF `LogoutConfirmModal`.

- **Auto breadcrumb & dynamic page titles**: Breadcrumb segments are derived automatically from `handle.title` in [`src/router.tsx`](./src/router.tsx). When a page needs a dynamic title (e.g., an entity username), call `usePageTitle` from `@euler-ui/console-kit/layout`:

```tsx
import { usePageTitle } from '@euler-ui/console-kit/layout';

usePageTitle(user ? user.username : null); // null → falls back to handle.title
```

- **Styling**: `@euler-ui/console-kit` and `@euler-ui/nova` import their own precompiled CSS automatically. [`src/index.css`](./src/index.css) only compiles this app's own Tailwind utilities and maps them to `@euler-ui/core` public CSS variables (`--background`, `--foreground`, `--destructive`, etc.).

## Sign-out

[`src/layout/LogoutConfirmModal.tsx`](./src/layout/LogoutConfirmModal.tsx) uses `@euler-ui/nova/alert-dialog` and `@euler-ui/nova/button` to own the logout protocol: on open it fetches a fresh CSRF token from `/_csrf`, renders a real `<form action="/logout" method="post">` with the token as a hidden input (the action URL comes from the `<meta name="logout-processing-url">` injected by Thymeleaf), and delegates submission to the browser. Spring Security's 302 is followed natively, giving a clean full-page reload.

## Icons

Menu / UI icons come from [`lucide-react`](https://lucide.dev). App-specific custom icons live in [`src/icons/`](./src/icons/) and are created with `createIcon` from `@euler-ui/core/icons`:

- `brand.tsx` — `Brand`, the Euler Project spiral-shell mark used in the sidebar header.
- `shield-lock.tsx` / `shield-oauth.tsx` — `ShieldLock` and `ShieldOAuth`, used by the OAuth2 menu group.
- `index.ts` — barrel export.

Adding a new icon: drop a new file next to `shield-oauth.tsx`, call `createIcon(name, paths)`, and re-export it from `index.ts`.

## Internationalization

[`src/i18n/index.ts`](./src/i18n/index.ts) delegates locale negotiation, antd locale mapping, and resource deep-merging to `createConsoleI18n` from `@euler-ui/console-kit/i18n`.

| Tag | Language |
| --- | --- |
| `zh-Hans` | Simplified Chinese |
| `en` | English |

`@euler-ui/nova` accessibility strings and `@euler-ui/console-kit` shell strings (`common.*`, `descriptions.*`, `breadcrumb.*`, `header.*`, `language.*`) are merged automatically underneath [`src/i18n/locales/`](./src/i18n/locales/).

## Adding a new page

1. Create the page component under `src/admin/` (feature pages typically use antd + `@euler-ui/console-kit/components`). Register it inside the `AntdAppRoute` node in [`src/router.tsx`](./src/router.tsx) if it calls `App.useApp()`.
2. Register the route in [`src/router.tsx`](./src/router.tsx) with `handle: { title: '<i18n-key>' }` so the breadcrumb picks it up automatically.
3. If the page belongs to a submenu group, add an entry to `buildMenuItems` in [`src/layout/ConsoleLayout.tsx`](./src/layout/ConsoleLayout.tsx).
4. Add the corresponding i18n keys under `nav.*` (menu label) and any page-specific keys under a dedicated namespace in [`src/i18n/locales/`](./src/i18n/locales/).

## Updating shared UI components

Shared design-system primitives (`@euler-ui/nova`) and console building blocks (`@euler-ui/console-kit`) are maintained in the `euler-ui` repository using the shadcn CLI and published publicly to npm. To pick up new releases here:

```bash
npm update @euler-ui/core @euler-ui/nova @euler-ui/console-kit
npm run lint && npm run build
```
