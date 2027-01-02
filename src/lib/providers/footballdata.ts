import type { Market, MarketCategory, Match, MatchScore, Selection } from "@/lib/types";
import { groupForCategory } from "@/lib/types";
import { LEAGUES as DIVISIONS, type History } from "@/lib/lab";
import { fitGoalModel, housePrice, overProbability, removeMargin } from "@/lib/poisson";

// Real fixtures, odds and results from https://www.football-data.co.uk. No key needed.
//
// fixtures.csv lists the next few days with average bookmaker odds. It is refreshed on
// Fridays and Tuesdays. The season files hold every result, with half-time score, corners
// and cards, and are refreshed within a day or two of each round.

const DEFAULT_BASE = "https://www.football-data.co.uk";

type Row = Record<string, string>;

export function parseCsv(text: string): Row[] {
  const [header, ...lines] = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (!header) return [];
  const columns = header.split(",").map((c) => c.trim());
  return lines.map((line) => {
    const cells = line.split(",");
    return Object.fromEntries(columns.map((c, i) => [c, (cells[i] ?? "").trim()]));
  });
}

/** Season part of the file path: the season that starts in summer 2026 is "2627". */
export function seasonCode(date: Date): string {
  const start = date.getUTCMonth() >= 6 ? date.getUTCFullYear() : date.getUTCFullYear() - 1;
  return `${start % 100}${(start + 1) % 100}`.padStart(4, "0");
}

/** The files give kick-off as UK local time ("26/12/2026", "12:30"). */
export function ukTimeToIso(date: string, time: string): string | null {
  const m = date.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  const t = (time || "15:00").match(/^(\d{1,2}):(\d{2})$/);
  if (!m || !t) return null;
  const utc = Date.UTC(+m[3], +m[2] - 1, +m[1], +t[1], +t[2]);
  const ukHour = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", hourCycle: "h23" }).format(utc)
  );
  const summerTime = ukHour !== new Date(utc).getUTCHours();
  return new Date(utc - (summerTime ? 3_600_000 : 0)).toISOString();
}

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function matchId(row: Row, iso: string): string {
  // No date in the id, so a postponed match still finds its result.
  return ["fd", seasonCode(new Date(iso)), row.Div, slug(row.HomeTeam), slug(row.AwayTeam)].join("_");
}

function shortName(name: string): string {
  const words = name.replace(/[^A-Za-z ]/g, "").split(/\s+/).filter(Boolean);
  const s = words.length > 1 ? words.map((w) => w[0]).join("").slice(0, 3) : name.slice(0, 3);
  return (s.length < 3 ? name.replace(/[^A-Za-z]/g, "").slice(0, 3) : s).toUpperCase();
}

const num = (v: string | undefined): number | null => {
  const n = v ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

const odds = (v: string | undefined): number | null => {
  const n = num(v);
  return n !== null && n > 1 ? n : null;
};

function market(id: string, title: string, category: MarketCategory, selections: Selection[]): Market {
  return { id, title, category, group: groupForCategory(category), selections };
}

function overUnder(prefix: string, line: number, pOver: number): Selection[] {
  return [
    { id: `${prefix}over_${line}`, label: "Over", sublabel: String(line), price: housePrice(pOver) },
    { id: `${prefix}under_${line}`, label: "Under", sublabel: String(line), price: housePrice(1 - pOver) },
  ];
}

export interface DivisionAverages {
  corners: number;
  cards: number;
}

/** Average corners and cards per match, or null before a division has enough results. */
export function divisionAverages(rows: Row[]): DivisionAverages | null {
  const stats = rows.map(rowStats).filter((s) => s !== null);
  if (stats.length < 20) return null;
  const mean = (f: (s: { corners: number; cards: number }) => number) =>
    stats.reduce((sum, s) => sum + f(s), 0) / stats.length;
  return { corners: mean((s) => s.corners), cards: mean((s) => s.cards) };
}

function rowStats(row: Row): { corners: number; cards: number } | null {
  const v = [row.HC, row.AC, row.HY, row.AY, row.HR, row.AR].map(num);
  if (v.some((n) => n === null)) return null;
  const [hc, ac, hy, ay, hr, ar] = v as number[];
  return { corners: hc + ac, cards: hy + ay + hr + ar };
}

export function fixtureToMatch(row: Row, averages?: DivisionAverages | null): Match | null {
  const league = DIVISIONS[row.Div];
  const iso = ukTimeToIso(row.Date, row.Time);
  const h = odds(row.AvgH);
  const d = odds(row.AvgD);
  const a = odds(row.AvgA);
  if (!league || !iso || !row.HomeTeam || !row.AwayTeam || !h || !d || !a) return null;

  const home = row.HomeTeam;
  const away = row.AwayTeam;
  const markets: Market[] = [
    market("1x2", "Match Result", "match", [
      { id: "home", label: home, sublabel: "Win", price: h },
      { id: "draw", label: "Draw", price: d },
      { id: "away", label: away, sublabel: "Win", price: a },
    ]),
  ];

  const line = num(row.AHh);
  const ahHome = odds(row.AvgAHH);
  const ahAway = odds(row.AvgAHA);
  // Quarter lines split the stake in two, which a leg here can't do.
  if (line !== null && ahHome && ahAway && Number.isInteger(line * 2)) {
    const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
    markets.push(
      market("handicap", "Match Handicap", "handicap", [
        { id: `hcap_home_${line}`, label: home, sublabel: signed(line), price: ahHome },
        { id: `hcap_away_${-line || 0}`, label: away, sublabel: signed(-line || 0), price: ahAway },
      ])
    );
  }

  const over = odds(row["Avg>2.5"]);
  const under = odds(row["Avg<2.5"]);
  if (over && under) {
    const [pHome, , pAway] = removeMargin([h, d, a]);
    const [pOver] = removeMargin([over, under]);
    markets.push(...derivedMarkets(home, away, { home: pHome, away: pAway, over25: pOver }, over, under));
  }

  if (averages) {
    for (const [id, title, mean] of [
      ["corners", "Total Corners", averages.corners],
      ["cards", "Total Cards", averages.cards],
    ] as const) {
      const l = Math.floor(mean) + 0.5;
      markets.push(market(id, title, id, overUnder(`${id}_`, l, overProbability(mean, l))));
    }
  }

  return {
    id: matchId(row, iso),
    league,
    leagueKey: `fd_${row.Div}`,
    home: { name: home, short: shortName(home) },
    away: { name: away, short: shortName(away) },
    commenceTime: iso,
    markets,
  };
}

/** Markets settled by the score alone, priced from the bookmakers' result and goals odds. */
function derivedMarkets(
  home: string,
  away: string,
  target: { home: number; away: number; over25: number },
  over25: number,
  under25: number
): Market[] {
  const m = fitGoalModel(target);
  const pick = (id: string, label: string, test: (h: number, a: number) => boolean, sublabel?: string): Selection => ({
    id,
    label,
    sublabel,
    price: housePrice(m.prob(test)),
  });
  const decided = m.prob((h, a) => h !== a);

  return [
    market("double_chance", "Double Chance", "match", [
      pick("1x", `${home} or Draw`, (h, a) => h >= a, "1X"),
      pick("12", "Either team", (h, a) => h !== a, "12"),
      pick("x2", `Draw or ${away}`, (h, a) => h <= a, "X2"),
    ]),
    market("dnb", "Draw No Bet", "match", [
      { id: "dnb_home", label: home, price: housePrice(m.prob((h, a) => h > a) / decided) },
      { id: "dnb_away", label: away, price: housePrice(m.prob((h, a) => h < a) / decided) },
    ]),
    market("totals", "Total Goals", "goals", [
      ...overUnder("", 1.5, m.prob((h, a) => h + a > 1.5)),
      { id: "over_2.5", label: "Over", sublabel: "2.5", price: over25 },
      { id: "under_2.5", label: "Under", sublabel: "2.5", price: under25 },
      ...overUnder("", 3.5, m.prob((h, a) => h + a > 3.5)),
    ]),
    market("btts", "Both Teams To Score", "goals", [
      pick("btts_yes", "Yes", (h, a) => h > 0 && a > 0),
      pick("btts_no", "No", (h, a) => h === 0 || a === 0),
    ]),
    market("team_total_home", `${home} Total Goals`, "goals", overUnder("tt_home_", 1.5, m.prob((h) => h > 1.5))),
    market("team_total_away", `${away} Total Goals`, "goals", overUnder("tt_away_", 1.5, m.prob((_, a) => a > 1.5))),
    market("odd_even", "Total Goals Odd/Even", "goals", [
      pick("odd", "Odd", (h, a) => (h + a) % 2 === 1),
      pick("even", "Even", (h, a) => (h + a) % 2 === 0),
    ]),
    market("win_to_nil", "Win To Nil", "goals", [
      pick("home", home, (h, a) => h > 0 && a === 0, "Win to nil"),
      pick("away", away, (h, a) => a > 0 && h === 0, "Win to nil"),
    ]),
    market(
      "correct_score",
      "Correct Score",
      "score",
      [[1, 0], [2, 0], [2, 1], [3, 0], [3, 1], [0, 0], [1, 1], [2, 2], [0, 1], [0, 2], [1, 2], [1, 3]].map(([x, y]) =>
        pick(`cs_${x}_${y}`, `${x}–${y}`, (h, a) => h === x && a === y, x > y ? home : y > x ? away : "Draw")
      )
    ),
    market("winning_margin", "Winning Margin", "score", [
      pick("wm_home1", `${home} by 1`, (h, a) => h - a === 1),
      pick("wm_home2", `${home} by 2+`, (h, a) => h - a >= 2),
      pick("wm_draw", "Draw", (h, a) => h === a),
      pick("wm_away1", `${away} by 1`, (h, a) => a - h === 1),
      pick("wm_away2", `${away} by 2+`, (h, a) => a - h >= 2),
    ]),
  ];
}

export function resultToScore(row: Row): MatchScore | null {
  const iso = ukTimeToIso(row.Date, row.Time);
  const home = num(row.FTHG);
  const away = num(row.FTAG);
  if (!DIVISIONS[row.Div] || !iso || home === null || away === null) return null;
  return { matchId: matchId(row, iso), home, away, completed: true, stats: rowStats(row) ?? undefined };
}

async function fetchCsv(path: string): Promise<Row[] | null> {
  const base = process.env.FOOTBALL_DATA_BASE_URL?.replace(/\/$/, "") || DEFAULT_BASE;
  try {
    const res = await fetch(`${base}/${path}`, {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(8000),
    });
    return res.ok ? parseCsv(await res.text()) : null;
  } catch {
    return null;
  }
}

/** Upcoming fixtures. Empty between two uploads; null when the site can't be reached. */
export async function getFootballDataMatches(now = new Date()): Promise<Match[] | null> {
  const fixtures = await fetchCsv("fixtures.csv");
  if (!fixtures) return null;
  const upcoming = fixtures.filter((r) => {
    const iso = DIVISIONS[r.Div] && ukTimeToIso(r.Date, r.Time);
    return iso && +new Date(iso) > +now;
  });
  const divisions = [...new Set(upcoming.map((r) => r.Div))];
  const averages = new Map(
    await Promise.all(
      divisions.map(async (div) => {
        const rows = await fetchCsv(`mmz4281/${seasonCode(now)}/${div}.csv`);
        return [div, rows && divisionAverages(rows)] as const;
      })
    )
  );
  return upcoming
    .map((r) => fixtureToMatch(r, averages.get(r.Div)))
    .filter((m) => m !== null)
    .sort((a, b) => +new Date(a.commenceTime) - +new Date(b.commenceTime));
}

/** Every result this season, for settling bets however long ago they were placed. */
export async function getFootballDataScores(now = new Date()): Promise<MatchScore[]> {
  const files = await Promise.all(
    Object.keys(DIVISIONS).map((div) => fetchCsv(`mmz4281/${seasonCode(now)}/${div}.csv`))
  );
  return files.flatMap((rows) => (rows ?? []).map(resultToScore).filter((s) => s !== null));
}

/** A result in the strategy lab's format (see `Row` in `@/lib/lab`), or null without full odds. */
export function resultToRow(row: Row, team: (name: string) => number): number[] | null {
  const iso = ukTimeToIso(row.Date, row.Time);
  const goals = [num(row.FTHG), num(row.FTAG)];
  const price = (...names: string[]) => names.map((n) => odds(row[n])).find((o) => o !== null) ?? null;
  const book = [
    price("B365H", "AvgH"),
    price("B365D", "AvgD"),
    price("B365A", "AvgA"),
    price("B365>2.5", "Avg>2.5"),
    price("B365<2.5", "Avg<2.5"),
  ];
  if (!iso || goals.includes(null) || book.includes(null)) return null;
  const cents = book.map((o) => Math.round(o! * 100));
  const best = ["MaxH", "MaxD", "MaxA", "Max>2.5", "Max<2.5"].map((n) => Math.round((price(n) ?? 0) * 100));
  const kickOff = new Date(iso);
  const start = Date.UTC(kickOff.getUTCFullYear() - (kickOff.getUTCMonth() < 6 ? 1 : 0), 6, 1);
  return [
    Math.floor((+kickOff - start) / 86_400_000),
    team(row.HomeTeam),
    team(row.AwayTeam),
    ...(goals as number[]),
    ...cents,
    ...cents.map((c, i) => Math.max(0, best[i] - c)),
  ];
}

/** This season so far, for the strategy lab. Null when no results can be loaded. */
export async function getFootballDataSeason(now = new Date()): Promise<History | null> {
  const teams: string[] = [];
  const numbers = new Map<string, number>();
  const team = (name: string) => {
    if (!numbers.has(name)) numbers.set(name, teams.push(name) - 1);
    return numbers.get(name)!;
  };
  const code = seasonCode(now);
  const divisions = await Promise.all(
    Object.keys(DIVISIONS).map(async (div) => [div, await fetchCsv(`mmz4281/${code}/${div}.csv`)] as const)
  );
  const season = Object.fromEntries(
    divisions
      .map(([div, rows]) => [div, (rows ?? []).map((r) => resultToRow(r, team)).filter((r) => r !== null)] as const)
      .filter(([, rows]) => rows.length)
  );
  return teams.length ? { teams, seasons: { [`20${code.slice(0, 2)}`]: season } } : null;
}
