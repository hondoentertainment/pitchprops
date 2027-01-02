// Tests a simple betting rule on past seasons of real odds and results.

/**
 * One match: day of the season, home and away team numbers, goals for each, then the odds ×100
 * for home, draw, away, over 2.5 and under 2.5, then how much more the best bookmaker paid for each.
 */
export type Row = number[];
/** Matches by division code. */
export type Season = Record<string, Row[]>;
export interface History {
  teams: string[];
  /** By the year the season starts. */
  seasons: Record<string, Season>;
}

export const BETS = {
  home: "Home win",
  draw: "Draw",
  away: "Away win",
  favorite: "Favorite to win",
  underdog: "Underdog to win",
  over: "Over 2.5 goals",
  under: "Under 2.5 goals",
} as const;
export type BetKind = keyof typeof BETS;

/** Each pair of teams meets once at each ground, so a pairing and season is a unique id. */
export const LEAGUES: Record<string, string> = {
  E0: "Premier League",
  E1: "Championship",
  E2: "League One",
  E3: "League Two",
  SP1: "La Liga",
  I1: "Serie A",
  D1: "Bundesliga",
  F1: "Ligue 1",
  N1: "Eredivisie",
  B1: "Belgian Pro League",
  P1: "Primeira Liga",
};

export interface Rule {
  bet: BetKind;
  /** Only bet when the odds are in this range. */
  min: number;
  max: number;
  /** Division code, or "all". */
  league: string;
  /** Take the best price of about 17 bookmakers instead of one bookmaker's. */
  best: boolean;
}

export const DEFAULT_RULE: Rule = { bet: "home", min: 1, max: 100, league: "all", best: false };

/** Which of home, draw, away, over, under the bet is on, given the odds in that order. */
export function outcomeFor(bet: BetKind, odds: number[]): number {
  switch (bet) {
    case "home":
      return 0;
    case "draw":
      return 1;
    case "away":
      return 2;
    case "over":
      return 3;
    case "under":
      return 4;
    case "favorite":
      return odds[0] <= odds[2] ? 0 : 2;
    case "underdog":
      return odds[0] <= odds[2] ? 2 : 0;
  }
}

function won(outcome: number, home: number, away: number): boolean {
  return [home > away, home === away, home < away, home + away > 2, home + away < 3][outcome];
}

/**
 * The chance the odds imply, once the bookmaker's cut is taken off. The cut is larger on long
 * shots, so each chance is raised to the one power that makes them add up to 1.
 */
export function fairChance(odds: number[], outcome: number): number {
  const market = outcome < 3 ? odds.slice(0, 3) : odds.slice(3, 5);
  let low = 0.5;
  let high = 2;
  for (let i = 0; i < 20; i++) {
    const mid = (low + high) / 2;
    if (market.reduce((sum, o) => sum + o ** -mid, 0) > 1) low = mid;
    else high = mid;
  }
  return odds[outcome] ** -low;
}

export interface PlacedTest {
  season: string;
  league: string;
  row: Row;
  outcome: number;
  price: number;
  won: boolean;
}

export interface TestResult {
  bets: number;
  wins: number;
  /** Per 1 staked. */
  profit: number;
  roi: number;
  averageOdds: number;
  worstRun: number;
  /** Chance that a rule with no edge would do at least this well. */
  luck: number;
  seasons: { season: string; bets: number; profit: number }[];
  last: PlacedTest[];
}

/** Chance that a normal draw is at least `z`. */
function upperTail(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const p =
    Math.exp((-z * z) / 2) *
    0.3989423 *
    t *
    (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z >= 0 ? p : 1 - p;
}

/** Stakes 1 on every match the rule picks, in date order. */
export function testRule(rule: Rule, seasons: Record<string, Season>): TestResult {
  let wins = 0;
  let profit = 0;
  let odds = 0;
  let run = 0;
  let worstRun = 0;
  let expected = 0;
  let variance = 0;
  const placed: PlacedTest[] = [];
  const perSeason: TestResult["seasons"] = [];

  for (const season of Object.keys(seasons).sort()) {
    const matches = Object.entries(seasons[season])
      .filter(([league]) => rule.league === "all" || rule.league === league)
      .flatMap(([league, rows]) => rows.map((row) => ({ league, row })))
      .sort((a, b) => a.row[0] - b.row[0]);
    const before = { bets: placed.length, profit };
    for (const { league, row } of matches) {
      const book = row.slice(5, 10).map((o) => o / 100);
      const outcome = outcomeFor(rule.bet, book);
      const price = rule.best ? (row[5 + outcome] + row[10 + outcome]) / 100 : book[outcome];
      if (price < rule.min || price > rule.max) continue;
      const hit = won(outcome, row[3], row[4]);
      const chance = fairChance(book, outcome);
      expected += chance * price - 1;
      variance += chance * (1 - chance) * price * price;
      profit += hit ? price - 1 : -1;
      odds += price;
      wins += hit ? 1 : 0;
      run = hit ? 0 : run + 1;
      worstRun = Math.max(worstRun, run);
      placed.push({ season, league, row, outcome, price, won: hit });
    }
    perSeason.push({ season, bets: placed.length - before.bets, profit: profit - before.profit });
  }

  const bets = placed.length;
  return {
    bets,
    wins,
    profit,
    roi: bets ? profit / bets : 0,
    averageOdds: bets ? odds / bets : 0,
    worstRun,
    luck: variance ? upperTail((profit - expected) / Math.sqrt(variance)) : 1,
    seasons: perSeason,
    last: placed.slice(-8).reverse(),
  };
}

/** Chance that at least one of `tries` rules with no edge does as well as one with this `luck`. */
export function luckAfter(luck: number, tries: number): number {
  return 1 - (1 - luck) ** Math.max(1, tries);
}

export const seasonLabel = (start: string) => `${start}–${String((Number(start) + 1) % 100).padStart(2, "0")}`;

/** Splits off the newest season, which the lab keeps hidden until a rule is ready. */
export function holdBack(history: History): { tuning: Record<string, Season>; hidden: Record<string, Season> } {
  const years = Object.keys(history.seasons).sort();
  const newest = years[years.length - 1];
  return {
    tuning: Object.fromEntries(years.slice(0, -1).map((y) => [y, history.seasons[y]])),
    hidden: { [newest]: history.seasons[newest] },
  };
}

export function ruleToQuery(rule: Rule): string {
  return new URLSearchParams({
    bet: rule.bet,
    min: String(rule.min),
    max: String(rule.max),
    league: rule.league,
    ...(rule.best ? { best: "1" } : {}),
  }).toString();
}

export function ruleFromQuery(query: string): Rule {
  const q = new URLSearchParams(query);
  const bet = q.get("bet") ?? "";
  const league = q.get("league") ?? "";
  const number = (key: string, fallback: number) => {
    const n = Number(q.get(key) ?? NaN);
    return n >= 1 && n <= 100 ? n : fallback;
  };
  return {
    bet: Object.hasOwn(BETS, bet) ? (bet as BetKind) : DEFAULT_RULE.bet,
    min: number("min", DEFAULT_RULE.min),
    max: number("max", DEFAULT_RULE.max),
    league: Object.hasOwn(LEAGUES, league) ? league : "all",
    best: q.get("best") === "1",
  };
}
