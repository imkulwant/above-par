# Progress

## Current state

- Phase 0 done on 2026-12-27. The app is live at https://imkulwant.github.io/above-par/.
  Kul gave the go-ahead for Phase 1. The [HUMAN] checks of Task 0.8 (install, offline start on both devices, the other two apps unchanged) were not reported in detail.
- Phase: 2, the engine core. Started on 2026-12-27 before Phase 1 was accepted, on Kul's instruction (`docs/DECISIONS.md`, row 6).
- Done in Phase 2: Tasks 2.1 and 2.2.
- Phase 1 still open: Task 1.8, Steps 5, 6 and 8, which need three real trading sessions from Mon 2026-12-28.
- Done in Phase 1: Tasks 1.1 to 1.7. The workflows are committed but not pushed: `deploy.yml` needs the `data` branch.
- Task 1.8 in progress. Done: the passphrase and secret (Kul), the `data` branch and the push, the first nightly run on 2026-12-27 (run 52159254541: all six sources answered GitHub's servers, 25 of 25 stocks, NSE check 25 of 25 within 0.5%), and "Change the passphrase" in the README.
- Step 4: on 2026-12-27 Kul reported that More → Data shows the published data with Yahoo and NSE prices. The report did not say whether both devices were checked.
- Next: three trading sessions from Mon 2026-12-28 are watched (Step 5), with one extra run at about 16:45 India time. Then record the outcome in `docs/DECISIONS.md` (Step 6) and commit (Step 8).
- First real run of the small job, on 2026-12-27 (Sunday): all six sources answered from this computer, 25 of 25 stocks, NSE check 25 of 25 within 0.5%, Yahoo's last trade 15:38 India time. Whether the sources answer GitHub's servers is still open (Task 1.8).

## Known issues and open items

- `npm audit` reports 4 moderate advisories in `glob` and `minimatch`, reached only through `vite-plugin-pwa` and `workbox-build` at build time. The only fix offered is a breaking downgrade of `vite-plugin-pwa`, so it waits for an upstream release.
- Vitest prints Node's `ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.` `learn-swedish` prints it too. Tests that need storage pass their own, so it is harmless.
