# Progress

## Current state

- Phase: 0, an installable app on both devices.
- Done: Tasks 0.1 to 0.7. The app is live at https://imkulwant.github.io/above-par/.
- Next task: 0.8, install and accept. It starts with [HUMAN] steps.

## Known issues and open items

- `npm audit` reports 4 moderate advisories in `glob` and `minimatch`, reached only through `vite-plugin-pwa` and `workbox-build` at build time. The only fix offered is a breaking downgrade of `vite-plugin-pwa`, so it waits for an upstream release.
- Vitest prints Node's `ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.` `learn-swedish` prints it too. Tests that need storage pass their own, so it is harmless.
