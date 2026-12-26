# Decisions

| # | Date | Decision | Reason |
| --- | --- | --- | --- |
| 1 | 2026-12-26 | Every name is prefixed for this app: database `above-par`, `localStorage` keys `par.`, events `par-`, service worker scope `/above-par/`. | The app shares its GitHub Pages origin with other apps, which share storage on that origin, so names must never collide. |
| 2 | 2026-12-26 | Code from `learn-swedish` is copied and adapted, not shared as a package. | Each app can change on its own, and there is no shared package to version and release. |
| 3 | 2026-12-26 | The accent colour is blue instead of the yellow of `learn-swedish`. | Green and red will mean profit and loss, and yellow sits too close to a warning. |
| 4 | 2026-12-26 | Commits use Kul's existing git identity, not GitHub's noreply address. | Kul's choice. The repository is public, so the author address of every commit is public too. |
| 5 | 2026-12-27 | The default branch is `master`, not `main`. Every `main` in the plans means `master`. | Kul created the repository on GitHub with `master` and chose to keep it. |
