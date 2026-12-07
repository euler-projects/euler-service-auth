import { defineConfig, type Alias } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Opt-in local @euler-ui/* hot linking without mutating package.json / lockfiles:
//   1. In euler-ui:   pnpm dev:js
//   2. In pages/admin: EULER_UI_LOCAL=1 npm run dev
// (Or pass a custom path: EULER_UI_LOCAL=/path/to/euler-ui npm run dev)
const localFlag = process.env.EULER_UI_LOCAL;
const eulerUiRoot = localFlag
  ? path.resolve(
      __dirname,
      localFlag === '1' || localFlag === 'true'
        ? '../../../euler-ui'
        : localFlag,
    )
  : null;

const localEulerPackages: [string, string][] = [
  ['@euler-ui/core', 'packages/ui-core'],
  ['@euler-ui/nova', 'packages/ui-nova'],
  ['@euler-ui/luma', 'packages/ui-luma'],
  ['@euler-ui/console-kit', 'packages/console-kit'],
];

const localEulerAliases: Alias[] = eulerUiRoot
  ? localEulerPackages.flatMap(([pkg, relDir]) => {
      const distDir = path.join(eulerUiRoot, relDir, 'dist');
      const escaped = pkg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return [
        { find: new RegExp(`^${escaped}$`), replacement: path.join(distDir, 'index.js') },
        { find: new RegExp(`^${escaped}/(.+\\.css)$`), replacement: path.join(distDir, '$1') },
        { find: new RegExp(`^${escaped}/(.+)$`), replacement: path.join(distDir, '$1.js') },
      ];
    })
  : [];

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // No `base` override: the built index.html is served by Spring as a
  // Thymeleaf template while assets are copied to the static root, so
  // they must stay absolute (`/assets/…`). A relative `base: './'`
  // would resolve against the `/admin/console` route and 404.
  resolve: {
    alias: [
      ...localEulerAliases,
      { find: '@', replacement: path.resolve(__dirname, 'src') },
    ],
    ...(eulerUiRoot
      ? {
          dedupe: [
            'react',
            'react-dom',
            'antd',
            'react-router',
            'i18next',
            'react-i18next',
          ],
        }
      : {}),
  },
  ...(eulerUiRoot
    ? {
        optimizeDeps: {
          exclude: localEulerPackages.map(([pkg]) => pkg),
        },
      }
    : {}),
  server: {
    port: 5173,
    host: '0.0.0.0',
    ...(eulerUiRoot ? { fs: { allow: [__dirname, eulerUiRoot] } } : {}),
  },
  build: {
    outDir: 'dist',
    // Emit hashed assets under `assets/admin/` so this app and the
    // sibling `entrance` app never collide in the shared Spring static
    // root: each owns one subdirectory under `/assets/`, both still
    // covered by the framework's `/assets/**` permitAll rule. build.sh
    // therefore only ever clears its own subdirectory, never the whole
    // static root.
    assetsDir: 'assets/admin',
    sourcemap: false,
  },
});
