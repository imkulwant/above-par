# Progress

## Current state

- Phase: 0, an installable app on both devices.
- Done: Task 0.1, the repository and configuration.
- Next task: 0.2, the Python engine layout.

## Known issues and open items

- `npm audit` reports 4 moderate advisories in `glob` and `minimatch`, reached only through `vite-plugin-pwa` and `workbox-build` at build time. The only fix offered is a breaking downgrade of `vite-plugin-pwa`, so it waits for an upstream release.
