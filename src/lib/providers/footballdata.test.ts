import { afterEach, describe, expect, it, vi } from "vitest";
import {
  divisionAverages,
  fixtureToMatch,
  getFootballDataMatches,
  getFootballDataScores,
  getFootballDataSeason,
  parseCsv,
  resultToScore,
  seasonCode,
  ukTimeToIso,
} from "@/lib/providers/footballdata";
import { fetchMatches } from "@/lib/providers";
import { gradeProviderLeg } from "@/lib/grade-provider";
import type { BetLeg } from "@/lib/types";

const FIXTURES = `\uFEFFDiv,Date,Time,HomeTeam,AwayTeam,Referee,AvgH,AvgD,AvgA,Avg>2.5,Avg<2.5,AHh,AvgAHH,AvgAHA
E0,26/12/2026,12:30,Aston Villa,Leeds,,2.16,3.45,3.2,1.82,1.91,-0.25,1.84,1.91
E0,26/12/2026,17:30,Hull,Liverpool,,5.44,4.42,1.52,1.55,2.36,1,1.91,1.84
SC0,26/12/2026,15:00,Celtic,Hearts,,1.5,4,6,1.7,2.1,-1,1.9,1.9
`;
const RESULTS = `Div,Date,Time,HomeTeam,AwayTeam,FTHG,FTAG,FTR,HTHG,HTAG,HTR,HC,AC,HY,AY,HR,AR
E0,21/08/2026,20:00,Arsenal,Coventry,3,0,H,2,0,H,7,3,1,2,0,0
E0,20/12/2026,16:30,Arsenal,Man United,3,2,H,1,1,D,4,6,2,4,0,0
E0,28/12/2026,17:30,Hull,Liverpool,1,2,A,0,1,A,,,,,,
`;
const [villa, hull, celtic] = parseCsv(FIXTURES);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function serve(files: Record<string, string>) {
  vi.stubGlobal("fetch", async (url: string) => {
    const hit = Object.entries(files).find(([path]) => url.endsWith(path));
    return hit ? new Response(hit[1]) : new Response("", { status: 404 });
  });
}

describe("dates", () => {
  it("reads kick-off as UK time, summer and winter", () => {
    expect(ukTimeToIso("26/12/2026", "12:30")).toBe("2026-12-26T12:30:00.000Z");
    expect(ukTimeToIso("21/08/2026", "20:00")).toBe("2026-08-21T19:00:00.000Z");
    expect(ukTimeToIso("soon", "20:00")).toBeNull();
  });

  it("changes season in July", () => {
    expect(seasonCode(new Date("2026-12-28"))).toBe("2627");
    expect(seasonCode(new Date("2027-05-20"))).toBe("2627");
    expect(seasonCode(new Date("2027-08-20"))).toBe("2728");
  });
});

describe("fixtures", () => {
  it("uses the bookmakers' odds and prices the rest close to them", () => {
    const m = fixtureToMatch(villa)!;
    const price = (market: string, sel: string) =>
      m.markets.find((x) => x.id === market)!.selections.find((s) => s.id === sel)!.price;
    expect(price("1x2", "home")).toBe(2.16);
    expect(price("totals", "over_2.5")).toBe(1.82);
    // Home or draw must pay less than either alone, and a home win refunding a draw sits between.
    expect(price("double_chance", "1x")).toBeLessThan(1.45);
    expect(price("double_chance", "1x")).toBeGreaterThan(1.15);
    expect(price("dnb", "dnb_home")).toBeLessThan(2.16);
    expect(price("totals", "over_1.5")).toBeLessThan(1.82);
    expect(price("totals", "over_3.5")).toBeGreaterThan(1.82);
  });

  it("offers a handicap only when a leg can be settled whole", () => {
    expect(fixtureToMatch(villa)!.markets.some((m) => m.id === "handicap")).toBe(false);
    const h = fixtureToMatch(hull)!.markets.find((m) => m.id === "handicap")!;
    expect(h.selections.map((s) => s.id)).toEqual(["hcap_home_1", "hcap_away_-1"]);
  });

  it("skips leagues where teams meet twice at one ground, and rows without odds", () => {
    expect(fixtureToMatch(celtic)).toBeNull();
    expect(fixtureToMatch({ ...villa, AvgH: "" })).toBeNull();
  });

  it("offers only markets that a result can settle", () => {
    const match = fixtureToMatch(hull, { corners: 10.2, cards: 4.1 })!;
    const score = { matchId: match.id, home: 1, away: 2, completed: true, stats: { corners: 9, cards: 5 } };
    for (const market of match.markets) {
      const graded = market.selections.map((s) =>
        gradeProviderLeg(
          {
            matchId: match.id,
            marketId: market.id,
            marketTitle: market.title,
            selectionId: `${match.id}::${market.id}::${s.id}`,
            selectionLabel: s.sublabel ? `${s.label} ${s.sublabel}` : s.label,
          } as BetLeg,
          score
        )
      );
      expect(graded, market.id).not.toContain(null);
      expect(market.selections.every((s) => s.price > 1), market.id).toBe(true);
    }
  });
});

describe("results", () => {
  it("matches a result to its fixture even when the match was moved", () => {
    const moved = parseCsv(RESULTS)[2];
    expect(resultToScore(moved)).toEqual({
      matchId: fixtureToMatch(hull)!.id, home: 1, away: 2, completed: true, stats: undefined,
    });
  });

  it("reads corners and cards", () => {
    expect(resultToScore(parseCsv(RESULTS)[1])?.stats).toEqual({ corners: 10, cards: 6 });
    expect(divisionAverages(parseCsv(RESULTS))).toBeNull();
  });
});

describe("loading", () => {
  it("lists only matches that have not started", async () => {
    serve({ "fixtures.csv": FIXTURES, "E0.csv": RESULTS });
    const matches = await getFootballDataMatches(new Date("2026-12-26T14:00:00Z"));
    expect(matches!.map((m) => m.home.name)).toEqual(["Hull"]);
    expect(await getFootballDataScores(new Date("2026-12-28"))).toHaveLength(3);
  });

  it("falls back to demo matches and says why", async () => {
    vi.stubEnv("ODDS_API_KEY", "");
    vi.stubEnv("ODDS_PROVIDER", "");
    serve({});
    expect(await fetchMatches()).toMatchObject({ source: "mock", note: expect.stringContaining("can't be loaded") });
    serve({ "fixtures.csv": FIXTURES.split("\n")[0] });
    expect(await fetchMatches()).toMatchObject({ source: "mock", note: expect.stringContaining("Tuesdays and Fridays") });
  });
});

describe("this season for the strategy lab", () => {
  const SEASON = `Div,Date,Time,HomeTeam,AwayTeam,FTHG,FTAG,B365H,B365D,B365A,AvgH,AvgD,AvgA,MaxH,MaxD,MaxA,B365>2.5,B365<2.5,Max>2.5,Max<2.5
E0,21/08/2026,20:00,Arsenal,Coventry,3,0,1.2,7,13,1.22,6.8,12,1.25,7.5,15,1.4,3,1.45,3.1
E0,03/01/2027,15:00,Coventry,Arsenal,0,1,,,,9,5.5,1.3,9.5,5.6,1.33,1.6,2.3,1.6,2.35
E0,04/01/2027,15:00,Hull,Leeds,0,1,,,,,,,,,,,,,
`;

  it("reads odds, best prices and results", async () => {
    serve({ "2627/E0.csv": SEASON });
    const season = await getFootballDataSeason(new Date("2027-01-10"));
    expect(season).toEqual({
      teams: ["Arsenal", "Coventry"],
      seasons: {
        "2026": {
          E0: [
            [51, 0, 1, 3, 0, 120, 700, 1300, 140, 300, 5, 50, 200, 5, 10],
            [186, 1, 0, 0, 1, 900, 550, 130, 160, 230, 50, 10, 3, 0, 5],
          ],
        },
      },
    });
  });

  it("is empty when the site can't be reached", async () => {
    serve({});
    expect(await getFootballDataSeason(new Date("2027-01-10"))).toBeNull();
  });
});
