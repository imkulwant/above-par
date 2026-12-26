# Progress

## Current state

- Phase: 0, an installable app on both devices.
- Done: Tasks 0.1 and 0.2.
- Next task: 0.3, device storage, platform and backup.

## Known issues and open items

- `npm audit` reports 4 moderate advisories in `glob` and `minimatch`, reached only through `vite-plugin-pwa` and `workbox-build` at build time. The only fix offered is a breaking downgrade of `vite-plugin-pwa`, so it waits for an upstream release.
