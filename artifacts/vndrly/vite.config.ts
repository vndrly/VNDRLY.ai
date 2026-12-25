import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import fs from 'node:fs';
import { parseEnv } from 'node:util';
import { fetchEnergyTicker } from '../api-server/src/lib/market-data/energy-ticker';
import { renderPublicPrivacyHtml, renderPublicTermsHtml, renderPublicSmsPolicyHtml } from './src/lib/public-legal-html';

const rawPort = process.env.PORT;

const port = rawPort ? Number(rawPort) : 5173;

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const basePath = process.env.BASE_PATH ?? "/";
const legalImages = new Map([
  ['back-sphere.png', 'VNDRLYai-Button-blank_1777361718577.png'],
  ['back-gloss.png', 'download_1777663665476.png'],
  ['back-arrow.png', 'Symbol_Arrow_Left_1777371273492.png'],
]);
const readLegalImage = (source: string) => fs.readFileSync(path.resolve(import.meta.dirname, '../../attached_assets', source));

export default defineConfig({
  base: basePath,
  optimizeDeps: {
    // Linked workspace packages are otherwise served file by file in dev.
    // This schema barrel fans out into hundreds of modules before a page
    // can mount, competing with normal API reads for localhost connections.
    include: ["@workspace/api-zod", "@workspace/gate-booth", "@workspace/plate-state"],
  },
  plugins: [{
    name: 'local-live-stream-connections',
    apply: 'serve',
    configureServer(server) {
      // Persistent SSE connections must not consume Vite's HTTP/1 slots:
      // lazy page modules otherwise wait behind live streams in other tabs.
      server.middlewares.use((req, res, next) => {
        if (req.method !== 'GET' || !req.headers.accept?.includes('text/event-stream')
          || !req.url?.startsWith('/api/') || req.headers.host !== 'localhost:5173') return next();
        try {
          const target = new URL(process.env.VITE_API_PROXY_TARGET ?? '');
          if (target.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(target.hostname)
            || target.port !== '8080' || target.pathname !== '/' || target.username || target.password) return next();
          res.writeHead(307, { Location: `http://localhost:8080${req.url}`, 'Cache-Control': 'no-store' });
          res.end();
        } catch { next(); }
      });
    },
  }, {
    name: 'local-bundled-recovery',
    apply: 'serve',
    configureServer(server) {
      const enabled = path.resolve(import.meta.dirname, '../../.local/workhub-bundled-recovery.enabled');
      if (!fs.existsSync(enabled)) return;
      const root = path.resolve(import.meta.dirname, 'dist/public');
      server.middlewares.use((req, res, next) => {
        if (!['GET', 'HEAD'].includes(req.method ?? '')) return next();
        const url = new URL(req.url ?? '/', 'http://localhost');
        if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/@') || url.pathname.startsWith('/src/')) return next();
        let file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
        if (!file.startsWith(root + path.sep)) file = path.join(root, 'index.html');
        if (!fs.existsSync(file) || !fs.statSync(file).isFile()) file = path.join(root, 'index.html');
        const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
        res.setHeader('Content-Type', types[path.extname(file)] ?? 'application/octet-stream');
        res.setHeader('Cache-Control', 'no-store');
        // Keep startup bundles off localhost's HTTP/1 API connection pool.
        // Long-lived event streams in other preview tabs must not block JavaScript.
        const localOrigin = req.headers.origin;
        if (localOrigin && /^http:\/\/(?:localhost|127\.0\.0\.1):5173$/.test(localOrigin)) {
          res.setHeader('Access-Control-Allow-Origin', localOrigin);
          res.setHeader('Vary', 'Origin');
        }
        const body = fs.readFileSync(file);
        res.end(req.method === 'HEAD' ? undefined : path.extname(file) === '.html'
          ? body.toString()
            .replaceAll('"/assets/', '"http://127.0.0.1:5173/assets/')
            .replace('<script type="module"', `<script>
              // Local SSE streams can occupy every HTTP/1 slot on :5173.
              // Bootstrap uses the existing API listener and the same host's cookie.
              // Other hosts and every other request keep their configured routing.
              if (location.origin === 'http://localhost:5173') {
                const localFetch = window.fetch.bind(window);
                window.fetch = (input, init) => {
                  const url = new URL(input instanceof Request ? input.url : String(input), location.href);
                  if (url.origin !== location.origin || !['/api/auth/me', '/api/auth/login', '/api/auth/logout'].includes(url.pathname)) return localFetch(input, init);
                  const target = new URL(url.pathname + url.search, 'http://localhost:8080');
                  return localFetch(input instanceof Request ? new Request(target, input) : target, { ...init, credentials: 'include' });
                };
              }
            </script><script type="module"`)
          : path.extname(file) === '.js'
            ? body.toString().replace('function(r){return"/"+r}', 'function(r){return"http://127.0.0.1:5173/"+r}').replaceAll('"/assets/', '"http://127.0.0.1:5173/assets/')
            : path.extname(file) === '.css' ? body.toString().replaceAll('/assets/', 'http://127.0.0.1:5173/assets/') : body);
      });
    },
  }, react(), {
    name: 'public-privacy-document',
    configureServer(server) {
      server.middlewares.use('/legal-assets', (req, res, next) => {
        const source = legalImages.get((req.url ?? '').split('?')[0].slice(1));
        if (!source || (req.method !== 'GET' && req.method !== 'HEAD')) return next();
        res.setHeader('Content-Type', 'image/png');
        res.end(readLegalImage(source));
      });
    },
    generateBundle: { order: 'post', handler(_options, bundle) {
      const entry = bundle['index.html'];
      if (entry?.type !== 'asset' || typeof entry.source !== 'string') throw new Error('Missing VNDRLY web entry');
      const appAssets = entry.source.match(/<script\b[^>]*type="module"[^>]*src="[^"]+"[^>]*><\/script>|<link\b[^>]*rel="(?:stylesheet|modulepreload)"[^>]*>/g) ?? [];
      if (!appAssets.some((tag) => tag.startsWith('<script'))) throw new Error('Missing public legal page app module');
      // Keep the public consent document available before the app loads and
      // without JavaScript. The regular app replaces it with the branded view.
      const appDocument = (html: string) => html
        .replace('</head>', `${appAssets.join('\n')}</head>`)
        .replace('<body>', '<body><div id="root">')
        .replace('</body>', '</div></body>');
      this.emitFile({ type: 'asset', fileName: 'legal/privacy/index.html', source: appDocument(renderPublicPrivacyHtml()) });
      this.emitFile({ type: 'asset', fileName: 'legal/terms/index.html', source: appDocument(renderPublicTermsHtml()) });
      this.emitFile({ type: 'asset', fileName: 'legal/messaging/index.html', source: appDocument(renderPublicSmsPolicyHtml('en')) });
      this.emitFile({ type: 'asset', fileName: 'sms/index.html', source: appDocument(renderPublicSmsPolicyHtml('en')) });
      this.emitFile({ type: 'asset', fileName: 'es/sms/index.html', source: appDocument(renderPublicSmsPolicyHtml('es')) });
      this.emitFile({ type: 'asset', fileName: 'es/legal/privacy/index.html', source: appDocument(renderPublicPrivacyHtml('es')) });
      this.emitFile({ type: 'asset', fileName: 'es/legal/terms/index.html', source: appDocument(renderPublicTermsHtml('es')) });
      this.emitFile({ type: 'asset', fileName: 'es/legal/messaging/index.html', source: appDocument(renderPublicSmsPolicyHtml('es')) });
      this.emitFile({ type: 'asset', fileName: 'legal/sms-enrollment-policy/index.html', source: appDocument(renderPublicSmsPolicyHtml()) });
      this.emitFile({ type: 'asset', fileName: 'es/legal/sms-enrollment-policy/index.html', source: appDocument(renderPublicSmsPolicyHtml('es')) });
      for (const [fileName, sourceName] of legalImages) {
        this.emitFile({ type: 'asset', fileName: `legal-assets/${fileName}`, source: readLegalImage(sourceName) });
      }
    } },
  }, {
    name: 'local-market-ticker',
    apply: 'serve',
    configureServer(server) {
      // Explicit local-only provider configuration; the key never enters browser code.
      if (!process.env.MASSIVE_API_KEY_FILE && !process.env.MASSIVE_API_KEY) return;
      let key = process.env.MASSIVE_API_KEY;
      if (!key && process.env.MASSIVE_API_KEY_FILE) {
        const raw = fs.readFileSync(process.env.MASSIVE_API_KEY_FILE, 'utf8').trim();
        const values = parseEnv(raw);
        key = Object.entries(values).find(([name]) => /massive|polygon|api.?key/i.test(name))?.[1]
          ?? (/^[A-Za-z0-9_-]+$/.test(raw) ? raw : undefined);
      }
      server.middlewares.use('/api/market/ticker', async (req, res) => {
        if (req.method !== 'GET') { res.statusCode=405;res.end();return; }
        res.setHeader('Content-Type','application/json');
        res.setHeader('Cache-Control','no-store');
        try {res.end(JSON.stringify(await fetchEnergyTicker(key)));}
        catch {res.statusCode=503;res.end(JSON.stringify({error:'Market data unavailable'}));}
      });
    },
  }],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "@assets": path.resolve(import.meta.dirname, "..", "..", "attached_assets"),
    },
    dedupe: ["react", "react-dom"],
  },
  root: path.resolve(import.meta.dirname),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    // Existing preview tabs may still reference the previous build's hashed chunks.
    emptyOutDir: !fs.existsSync(path.resolve(import.meta.dirname, '../../.local/workhub-bundled-recovery.enabled')),
    rollupOptions: {
      // Validation modules declare schemas only. Do not retain unrelated API
      // schemas merely because a startup client imports the package barrel.
      treeshake: {
        moduleSideEffects: id => !id.replace(/\\/g, "/").includes("/lib/api-zod/src/"),
      },
      output: {
        // Keep shared startup dependencies (React and runtime helpers) out of
        // page-only map, chart and PDF chunks. Pulling them into those chunks
        // makes every page download and execute all three before it can mount.
        onlyExplicitManualChunks: true,
        manualChunks(id) {
          if (id.includes("node_modules/mapbox-gl")) {
            return "mapbox-map";
          }
          if (id.includes("node_modules/recharts")) {
            return "vendor-recharts";
          }
          if (id.includes("node_modules/jspdf") || id.includes("node_modules/svg2pdf")) {
            return "vendor-pdf";
          }
        },
      },
    },
  },
  server: {
    port,
    strictPort: true,
    host: "0.0.0.0",
    allowedHosts: true,
    fs: {
      strict: true,
      deny: ["**/.*"],
    },
    // Optional dev-only proxy for /api so end-to-end tests (which hit the
    // vite dev server directly) can reach the api-server. No effect when
    // VITE_API_PROXY_TARGET is unset.
    ...(process.env.VITE_API_PROXY_TARGET
      ? {
          proxy: {
            ...(process.env.VITE_COVERAGE_API_PROXY_TARGET ? {
                "/api/storage/upload/": {
                  target: process.env.VITE_COVERAGE_API_PROXY_TARGET,
                  changeOrigin: true,
                },
                "^/api/work-hub/(?:channels|file-library)(?:/|\\?|$)": {
                  target: process.env.VITE_COVERAGE_API_PROXY_TARGET,
                  changeOrigin: true,
                },
              "/api/native-operations/pickup-shifts": {
                target: process.env.VITE_COVERAGE_API_PROXY_TARGET,
                changeOrigin: true,
              },
              "/api/work-hub/site-shift-plans": {
                target: process.env.VITE_COVERAGE_API_PROXY_TARGET,
                changeOrigin: true,
              },
            } : {}),
            "/api": {
              target: process.env.VITE_API_PROXY_TARGET,
              changeOrigin: true,
            },
          },
        }
      : {}),
  },
  preview: {
    port,
    host: "0.0.0.0",
    allowedHosts: true,
    ...(process.env.VITE_API_PROXY_TARGET
      ? {
          proxy: {
            "/api": {
              target: process.env.VITE_API_PROXY_TARGET,
              changeOrigin: true,
            },
          },
        }
      : {}),
  },
});
