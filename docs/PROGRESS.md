# Progress

## Current state

- Phase 0 done on 2026-12-27. The app is live at https://imkulwant.github.io/above-par/.
  Kul gave the go-ahead for Phase 1. The [HUMAN] checks of Task 0.8 (install, offline start on both devices, the other two apps unchanged) were not reported in detail.
- Phase: 1, the lock and the pipeline.
- Done in Phase 1: Tasks 1.1 to 1.7. The workflows are committed but not pushed: `deploy.yml` needs the `data` branch.
- Next task: 1.8, Kul's steps: the passphrase, the secret, the `data` branch, then the push.
- First real run of the small job, on 2026-12-27 (Sunday): all six sources answered from this computer, 25 of 25 stocks, NSE check 25 of 25 within 0.5%, Yahoo's last trade 15:38 India time. Whether the sources answer GitHub's servers is still open (Task 1.8).

## Known issues and open items

- `npm audit` reports 4 moderate advisories in `glob` and `minimatch`, reached only through `vite-plugin-pwa` and `workbox-build` at build time. The only fix offered is a breaking downgrade of `vite-plugin-pwa`, so it waits for an upstream release.
- Vitest prints Node's `ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.` `learn-swedish` prints it too. Tests that need storage pass their own, so it is harmless.
