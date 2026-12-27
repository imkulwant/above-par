import { copyFileSync, existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { CONTENT_SECURITY_POLICY } from './csp.ts'

/**
 * A GitHub Pages project site lives at https://<owner>.github.io/<repo>/, so
 * the built app needs that prefix on every URL. Build with BASE_PATH=/ for a
 * custom domain, which serves the app from the root.
 */
const PAGES_BASE = '/above-par/'

/**
 * GitHub Pages has no single-page-app fallback: an unknown path such as
 * /history gets 404.html. Copying index.html there lets a deep link or a
 * reload on any screen load the app.
 */
function spaFallback404(): Plugin {
  let outDir = 'dist'
  return {
    name: 'spa-404-fallback',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir
    },
    closeBundle() {
      copyFileSync(join(outDir, 'index.html'), join(outDir, '404.html'))
    },
  }
}

/**
 * Adds the Content-Security-Policy and a no-referrer policy as <meta> tags,
 * first in <head> so they cover everything after them. Build only: Vite's dev
 * server injects an inline script for hot reload, which this policy blocks.
 */
function securityMeta(): Plugin {
  return {
    name: 'security-meta',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        injectTo: 'head-prepend',
        attrs: {
          'http-equiv': 'Content-Security-Policy',
          content: CONTENT_SECURITY_POLICY,
        },
      },
      {
        tag: 'meta',
        injectTo: 'head-prepend',
        attrs: { name: 'referrer', content: 'no-referrer' },
      },
    ],
  }
}

/**
 * Serves `.data/` at `/data/` on the development server, so `npm run dev`
 * shows the example data or the last scan. Only the manifest and the
 * encrypted files are answered; anything else is a 404.
 */
function serveData(): Plugin {
  const ALLOWED = /^(manifest\.json|[a-z0-9-]+\.[0-9a-f]{16}\.bin)$/
  return {
    name: 'serve-data',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/data', (req, res) => {
        const name = (req.url ?? '').split('?')[0]!.replace(/^\//, '')
        const file = join('.data', name)
        if (!ALLOWED.test(name) || !existsSync(file)) {
          res.statusCode = 404
          res.end('Not found')
          return
        }
        res.setHeader(
          'content-type',
          name.endsWith('.json')
            ? 'application/json'
            : 'application/octet-stream',
        )
        res.setHeader('cache-control', 'no-cache')
        res.end(readFileSync(file))
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ command, isPreview }) => {
  // The dev server stays at the root, so localhost:5173 just works. Builds and
  // `vite preview` use the deployment base.
  const base =
    command === 'build' || isPreview
      ? (process.env.BASE_PATH ?? PAGES_BASE)
      : '/'
  // The base with RegExp characters escaped, for the caching rules below.
  const escaped = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

  return {
    base,
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        strategies: 'generateSW',
        // A new service worker waits until the app tells it to take over, so
        // a release can never swap code while a trade is being entered.
        registerType: 'prompt',
        // An external script, not an inline one, because the CSP allows no
        // inline scripts.
        injectRegister: 'script',
        includeAssets: ['favicon.svg', 'icons/apple-touch-icon-180.png'],
        // iOS honours name, short_name, scope, icons, display, start_url, id
        // and theme_color. It ignores background_color, orientation and
        // shortcuts, so none of those carry any behaviour here. `id` carries
        // the base on purpose: iOS resolves it against the origin, which a
        // project site shares with every other site of the same owner.
        manifest: {
          id: base,
          name: 'Above Par',
          short_name: 'Above Par',
          start_url: base,
          scope: base,
          display: 'standalone',
          theme_color: '#142638',
          background_color: '#142638',
          icons: [
            {
              src: `${base}icons/icon-192.png`,
              sizes: '192x192',
              type: 'image/png',
            },
            {
              src: `${base}icons/icon-512.png`,
              sizes: '512x512',
              type: 'image/png',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,json}'],
          // iOS fetches startup images itself, not through the service worker.
          // Data files are never precached: they change every trading day.
          globIgnores: ['icons/startup-*.png', 'data/**'],
          // Relative to the service worker, so it follows the base.
          navigateFallback: 'index.html',
          cleanupOutdatedCaches: true,
          // So the data of the very first visit is saved too. Updates still
          // wait for a tap, because the new worker waits to be activated.
          clientsClaim: true,
          // Cache names start with `par-`, because all of Kul's apps share one
          // origin. Each rule's pattern is a RegExp, not a function: the
          // service worker gets a copy without the variables around it.
          runtimeCaching: [
            {
              // GitHub Pages lets browsers keep a file for 10 minutes, so the
              // manifest is fetched with no-cache, and the saved copy is used
              // only when the network fails or is slower than 5 seconds.
              urlPattern: new RegExp(`${escaped}data/manifest\\.json$`),
              handler: 'NetworkFirst',
              options: {
                cacheName: 'par-manifest-v1',
                networkTimeoutSeconds: 5,
                fetchOptions: { cache: 'no-cache' },
                cacheableResponse: { statuses: [200] },
              },
            },
            {
              // A hashed path never changes its content, so it is kept.
              urlPattern: new RegExp(
                `${escaped}data/[a-z0-9-]+\\.[0-9a-f]{16}\\.bin$`,
              ),
              handler: 'CacheFirst',
              options: {
                cacheName: 'par-data-v1',
                cacheableResponse: { statuses: [200] },
                expiration: { maxEntries: 60, purgeOnQuotaError: true },
              },
            },
          ],
        },
      }),
      spaFallback404(),
      securityMeta(),
      serveData(),
    ],
    build: {
      // The CSP allows no data: URIs, so never inline assets into CSS or JS.
      assetsInlineLimit: 0,
      // The budget that matters is 250 KB of gzipped JavaScript, checked by
      // scripts/check-bundle-size.mjs in `verify`. Vite's own warning counts
      // minified bytes before compression, so it is set above where that
      // budget would bite first.
      chunkSizeWarningLimit: 900,
    },
  }
})
