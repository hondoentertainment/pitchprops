# PitchProps — Product Roadmap

**Last updated:** 2027-01-02
**Current version:** v0.6.0 · Live at [pitchprops.vercel.app](https://pitchprops.vercel.app)

---

## v0.6 — Strategy lab

| Feature | Evidence |
|---------|----------|
| Test a betting rule on six real seasons, with the newest held back | `src/app/lab/page.tsx`, `src/lib/lab.ts` |
| Leaderboard of real strategies instead of made-up players | `src/lib/leaderboard.ts` |

## v0.5 — Real results

| Feature | Evidence |
|---------|----------|
| Real fixtures, odds and results with no key | `src/lib/providers/footballdata.ts` |
| Bets settle only on real results, or are refunded | `src/lib/settle.ts` |
| Goal, corner and card prices from a model | `src/lib/poisson.ts` |

## v0.4 — Shipped

| Feature | Evidence |
|---------|----------|
| Service worker + offline shell | `public/sw.js`, `ServiceWorkerRegister.tsx`, `/offline` |
| Shareable bet image cards | `src/app/api/share/bet/route.tsx`, `ShareBetButton.tsx` |
| Player/bookings grading from event stats | `src/lib/mock-events.ts`, `grade-provider.ts`, `MatchEvents` |
| Dark / light theme toggle | `ThemeToggle.tsx`, `globals.css` |
| E2E score-graded settlement | `e2e/score-graded.spec.ts` |

## v0.3 — Shipped

Provider score grading, share text, PWA manifest, CI/E2E, production deploy.

## v0.1–v0.2 — Shipped

Core app, quality gate, toasts, mobile/a11y.

---

## P1 — Next up

| Feature | Status | Notes |
|---------|--------|-------|
| GitHub remote + CI on push | ✅ | https://github.com/hondoentertainment/pitchprops |
| Vercel Git auto-deploy | ⬜ | Connect repo in Vercel → Settings → Git |
| `ODDS_API_KEY` in Vercel env | ⬜ | Optional. Adds fixtures further ahead |

## P2 — Later

| Feature | Notes |
|---------|-------|
| Accounts + cloud sync | Auth + backend |
| OG meta for shared bet URLs | Deep links to bet state |
| Live player events from real API | Replace mock `MatchEvents` |

## P3 — Someday

Daily challenges, analytics.

---

## Changelog

- **2027-01-02** — v0.6.0: Strategy lab on 26,182 real matches. The leaderboard now ranks real strategies.
- **2026-12-28** — v0.5.0: Bets settle on real results. Real fixtures without a key. Matches that have kicked off can't be bet on.
- **2026-06-22** — v0.4.0: Offline SW, share image cards, event-based player grading, theme toggle, score-graded E2E.
- **2026-06-21** — v0.3.0: Score grading, share text, PWA, CI, production deploy.
- **2026-06-20** — v0.1 baseline.
