// Prices for markets that no bookmaker feed gives us, derived from the ones it does.
// Goals for each side are treated as independent Poisson counts whose means are fitted
// to the bookmakers' match-result and over/under 2.5 odds.

const MAX_GOALS = 10;
/** Share of each fair price kept by the house on derived markets. */
const HOUSE_MARGIN = 0.06;

export function poisson(k: number, mean: number): number {
  let p = Math.exp(-mean);
  for (let i = 1; i <= k; i++) p *= mean / i;
  return p;
}

/** Turn decimal odds into probabilities that add up to 1. */
export function removeMargin(odds: number[]): number[] {
  const raw = odds.map((o) => 1 / o);
  const total = raw.reduce((a, b) => a + b, 0);
  return raw.map((p) => p / total);
}

export interface GoalModel {
  home: number;
  away: number;
  /** Probability that the final score satisfies `test`. */
  prob: (test: (home: number, away: number) => boolean) => number;
}

export function goalModel(home: number, away: number): GoalModel {
  const h = Array.from({ length: MAX_GOALS + 1 }, (_, k) => poisson(k, home));
  const a = Array.from({ length: MAX_GOALS + 1 }, (_, k) => poisson(k, away));
  return {
    home,
    away,
    prob: (test) => {
      let p = 0;
      for (let i = 0; i <= MAX_GOALS; i++) {
        for (let j = 0; j <= MAX_GOALS; j++) if (test(i, j)) p += h[i] * a[j];
      }
      return p;
    },
  };
}

/** Find goal means that reproduce the bookmakers' home, away and over-2.5 probabilities. */
export function fitGoalModel(target: { home: number; away: number; over25: number }): GoalModel {
  let best = { home: 1.4, away: 1.1, error: Infinity };
  const search = (h0: number, a0: number, span: number, step: number) => {
    for (let h = Math.max(0.1, h0 - span); h <= h0 + span; h += step) {
      for (let a = Math.max(0.1, a0 - span); a <= a0 + span; a += step) {
        const m = goalModel(h, a);
        const error =
          (m.prob((x, y) => x > y) - target.home) ** 2 +
          (m.prob((x, y) => x < y) - target.away) ** 2 +
          (m.prob((x, y) => x + y > 2.5) - target.over25) ** 2;
        if (error < best.error) best = { home: h, away: a, error };
      }
    }
  };
  search(2.1, 2.1, 2, 0.2);
  search(best.home, best.away, 0.2, 0.04);
  return goalModel(best.home, best.away);
}

/** Decimal price for a probability, with the house margin taken off. */
export function housePrice(p: number): number {
  const price = (1 - HOUSE_MARGIN) / Math.max(p, 0.01);
  return Math.max(1.01, Math.round(price * 100) / 100);
}

/** Probability that a Poisson count with this mean goes over a half-point line. */
export function overProbability(mean: number, line: number): number {
  let under = 0;
  for (let k = 0; k < line; k++) under += poisson(k, mean);
  return 1 - under;
}
