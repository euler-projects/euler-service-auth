import { defineConfig, type Alias, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Opt-in local @euler-ui/* hot linking without mutating package.json / lockfiles:
//   npm run dev:local
// (Or pass a custom path: EULER_UI_LOCAL=/path/to/euler-ui npm run dev;
//  set EULER_UI_WATCH=0 to reuse an already-running euler-ui watcher.)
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

function localEulerWatchPlugin(rootDir: string): Plugin {
  return {
    name: 'euler-ui-local-watch',
    apply: 'serve',
    configureServer(server) {
      if (!fs.existsSync(rootDir)) {
        throw new Error(
          `Local euler-ui not found at ${rootDir}. Run "npm run dev" instead, or set EULER_UI_LOCAL=/path/to/euler-ui.`,
        );
      }
      if (process.env.EULER_UI_WATCH === '0') return;
      const missingDist = localEulerPackages.some(
        ([, relDir]) => !fs.existsSync(path.join(rootDir, relDir, 'dist/index.js')),
      );
      if (missingDist) {
        const res = spawnSync('pnpm', ['build'], { cwd: rootDir, stdio: 'inherit' });
        if (res.status !== 0) {
          throw new Error(`Failed to build local euler-ui at ${rootDir}`);
        }
      }
      const child = spawn('pnpm', ['-r', '--parallel', 'run', 'dev:js'], {
        cwd: rootDir,
        stdio: 'inherit',
        detached: process.platform !== 'win32',
      });
      const cleanup = () => {
        if (child.killed || child.exitCode !== null) return;
        try {
          if (process.platform !== 'win32' && child.pid) {
            process.kill(-child.pid, 'SIGTERM');
          } else {
            child.kill('SIGTERM');
          }
        } catch {
          // Process already exited.
        }
      };
      server.httpServer?.once('close', cleanup);
      process.once('exit', cleanup);
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    ...(eulerUiRoot ? [localEulerWatchPlugin(eulerUiRoot)] : []),
  ],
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
