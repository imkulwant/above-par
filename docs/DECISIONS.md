# Decisions

| # | Date | Decision | Reason |
| --- | --- | --- | --- |
| 1 | 2026-12-26 | Every name is prefixed for this app: database `above-par`, `localStorage` keys `par.`, events `par-`, service worker scope `/above-par/`. | The app shares its GitHub Pages origin with other apps, which share storage on that origin, so names must never collide. |
| 2 | 2026-12-26 | Code from `learn-swedish` is copied and adapted, not shared as a package. | Each app can change on its own, and there is no shared package to version and release. |
| 3 | 2026-12-26 | The accent colour is blue instead of the yellow of `learn-swedish`. | Green and red will mean profit and loss, and yellow sits too close to a warning. |
| 4 | 2026-12-26 | Commits use Kul's existing git identity, not GitHub's noreply address. | Kul's choice. The repository is public, so the author address of every commit is public too. |
| 5 | 2026-12-27 | The default branch is `master`, not `main`. Every `main` in the plans means `master`. | Kul created the repository on GitHub with `master` and chose to keep it. |
| 6 | 2026-12-27 | Phase 2 starts before Phase 1 is accepted. Task 1.8, Steps 5, 6 and 8 (watching three trading sessions and recording them) stay open and are finished when the sessions have happened. | Kul's choice: development should not wait for the calendar. The first nightly run on GitHub already showed that every source answers, so Task 1.9 is unlikely to be needed. |
| 7 | 2026-12-27 | The nightly run reads the Nifty 500 list every evening, with one request, instead of refreshing it monthly. A broken download raises an error and keeps the old list. | Simpler than a monthly refresh, and it keeps the same promise: the list is never more than a day old. |
| 8 | 2026-12-27 | Task 2.10 (the broker questions) is dropped. The app assumes no particular broker: the first sale stays at session 3, and the costs start from the spec's defaults, which Kul can change in the app. | Kul's choice: the app produces its output from principles and technical rules, not from one broker's terms. Session 3 is the strictest case in the spec, so the odds hold for every account anyway. |
