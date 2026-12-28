# PitchProps ⚽ — Proprietary Soccer Prop Bets

A play-money soccer **prop betting** platform with real fixtures, odds and results, single & parlay bet slips, and a rich, "fun & unique" performance-tracking layer (ROI, win streaks, profit curve, achievements, and a daily leaderboard).

> Entertainment only. **No real money** is wagered or paid out. The in-app currency is "PC" (PitchCoins).

## Features

- **Markets & props** — Match Result, Double Chance, Draw No Bet, Handicap, Total Goals, Both Teams To Score, Correct Score, Winning Margin, Corners and Cards. Create your own props too.
- **Bet slip** — Add selections from anywhere, build singles or parlays (auto-combines odds), set a stake, and rate your **confidence** (1–5 ★).
- **Real settlement** — Bets settle on the real final score, corners and cards. A bet stays open until its result is in, and is refunded if none arrives within two weeks.
- **Performance dashboard** (`/bets`) — Balance, lifetime profit, ROI, win rate, current/best streak, biggest win, average odds, open exposure, an SVG **profit curve**, and **achievements**.
- **Leaderboard** (`/leaderboard`) — You vs. ten computer players with made-up daily results.
- **No setup** — Real matches load with no key. Demo matches fill in when none are listed, and are labelled as demo.

## Tech stack

- **Next.js 16** (App Router, Turbopack) + **React 19** + **TypeScript**
- **Tailwind CSS** for styling
- **Zustand** (with `persist`) for the play-money store (balance, slip, bets) — saved to `localStorage`
- Server-side **API proxy** (`/api/matches`, `/api/scores`) fetches the data and keeps any API key secret

## Getting started

```bash
npm install
npm run dev
# open http://localhost:3000
```

## Where the matches come from

The app tries these in order:

1. **[The Odds API](https://the-odds-api.com)**, only if you set `ODDS_API_KEY` (see `.env.example`). It covers more days ahead. Player props are not offered, because its scores have no player stats to settle them with.
2. **[football-data.co.uk](https://www.football-data.co.uk)**, with no key. Eleven European leagues. Fixtures with average bookmaker odds are added on Tuesdays and Fridays for the next few days, and results follow within a few days of each round.
3. **Demo matches** with made-up results, including player props. Set `ODDS_PROVIDER=mock` to always use them.

football-data.co.uk gives odds for the match result, over/under 2.5 goals and the handicap. The app prices the other goal markets from those with a Poisson model (`src/lib/poisson.ts`), and corners and cards from the league's average this season, less a 6% house margin.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm run start` | Run the production build |
| `npm run lint` | Lint with ESLint (flat config) |
| `npm test` | Run unit tests (Vitest) |
| `npm run test:e2e` | Build + Playwright E2E happy path |

## Deploy

The app is configured for [Vercel](https://vercel.com) (`vercel.json`). Connect the GitHub repo for automatic deploys on push, or run:

```bash
npx vercel --prod
```

## Project structure

```
src/
  app/
    api/matches/route.ts   # server proxy: live odds or mock fallback
    page.tsx               # matches board + league filter
    match/[id]/page.tsx    # all prop markets for a match
    bets/page.tsx          # performance dashboard
    leaderboard/page.tsx   # user vs. bots
  components/               # NavBar, BetSlip, OddsButton, MatchCard, ProfitChart, ...
  lib/
    providers/             # footballdata.ts, theoddsapi.ts, mock.ts, index.ts (adapter)
    poisson.ts             # prices for markets without bookmaker odds
    settle.ts              # settles a bet from results
    store.ts               # Zustand play-money store + settlement
    stats.ts               # ROI, streaks, profit curve, achievements
    leaderboard.ts         # simulated bettors
    types.ts               # domain types
```

## Swapping in a different data provider

Implement a function returning `Match[]` (see `src/lib/types.ts`) and wire it in `src/lib/providers/index.ts`. The rest of the app is provider-agnostic.
