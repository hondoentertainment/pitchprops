import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_RULE, LEAGUES, fairChance, holdBack, luckAfter, outcomeFor, ruleFromQuery, ruleToQuery, seasonLabel, testRule, type History, type Row, type Rule } from "@/lib/lab";
import { buildLeaderboard } from "@/lib/leaderboard";
import type { PlacedBet } from "@/lib/types";

const row = (day: number, goals: [number, number], odds = [200, 350, 400, 190, 195], extra = [10, 10, 10, 0, 0]): Row => [day, 0, 1, ...goals, ...odds, ...extra];
const rule = (r: Partial<Rule>): Rule => ({ ...DEFAULT_RULE, ...r });
const season = { "2024": { E0: [row(1, [2, 0]), row(2, [1, 1]), row(3, [0, 3])] } };

describe("testRule", () => {
  it("stakes 1 on each match and pays the odds", () => {
    expect(testRule(rule({ bet: "home" }), season)).toMatchObject({ bets: 3, wins: 1, profit: -1, averageOdds: 2, worstRun: 2 });
    expect(testRule(rule({ bet: "draw" }), season).profit).toBeCloseTo(0.5);
    expect(testRule(rule({ bet: "over" }), season).profit).toBeCloseTo(-1.1);
    expect(testRule(rule({ bet: "under" }), season).wins).toBe(2);
  });

  it("takes the best price when shopping around", () => {
    expect(testRule(rule({ bet: "home", best: true }), season).profit).toBeCloseTo(-0.9);
  });

  it("keeps to the odds and league asked for", () => {
    expect(testRule(rule({ min: 2.01 }), season).bets).toBe(0);
    expect(testRule(rule({ max: 2 }), season).bets).toBe(3);
    expect(testRule(rule({ league: "D1" }), season)).toMatchObject({ bets: 0, roi: 0, luck: 1 });
  });

  it("bets in date order across leagues", () => {
    const mixed = { "2024": { E0: [row(1, [0, 1]), row(9, [0, 1])], D1: [row(5, [1, 0])] } };
    expect(testRule(rule({ bet: "home" }), mixed).worstRun).toBe(1);
  });

  it("calls a big winning record unlikely to be luck", () => {
    const many = (goals: [number, number]) => ({ "2024": { E0: Array.from({ length: 100 }, (_, i) => row(i, i % 4 ? goals : [0, 0])) } });
    expect(testRule(rule({ bet: "home" }), many([1, 0])).luck).toBeLessThan(0.001);
    expect(testRule(rule({ bet: "home" }), many([0, 1])).luck).toBeGreaterThan(0.99);
  });
});

it("takes the bookmaker's cut off, more from long shots", () => {
  const odds = [1.3, 5.5, 10, 1.8, 2];
  const chances = [0, 1, 2].map((i) => fairChance(odds, i));
  expect(chances[0] + chances[1] + chances[2]).toBeCloseTo(1, 4);
  expect(chances[0] * 1.3).toBeGreaterThan(chances[2] * 10);
  expect(fairChance(odds, 3) + fairChance(odds, 4)).toBeCloseTo(1, 4);
});

it("finds the favorite and the underdog", () => {
  expect(outcomeFor("favorite", [3, 3, 2, 2, 2])).toBe(2);
  expect(outcomeFor("underdog", [3, 3, 2, 2, 2])).toBe(0);
});

it("counts how many rules were tried", () => {
  expect(luckAfter(0.1, 1)).toBeCloseTo(0.1);
  expect(luckAfter(0.1, 10)).toBeCloseTo(0.651, 2);
});

it("puts a rule in a link and back, and survives a broken link", () => {
  const r = rule({ bet: "underdog", min: 5, league: "SP1", best: true });
  expect(ruleFromQuery(ruleToQuery(r))).toEqual(r);
  expect(ruleFromQuery("bet=constructor&min=-4&max=zz&league=toString")).toEqual(DEFAULT_RULE);
});

describe("the saved seasons", () => {
  const history: History = JSON.parse(readFileSync("public/data/history.json", "utf8"));

  it("are complete and make sense", () => {
    const years = Object.keys(history.seasons);
    expect(years.map(seasonLabel)).toEqual(["2020–21", "2021–22", "2022–23", "2023–24", "2024–25", "2025–26"]);
    for (const year of years) {
      expect(Object.keys(history.seasons[year]).sort()).toEqual(Object.keys(LEAGUES).sort());
      // Every Premier League season has 380 matches.
      expect(history.seasons[year].E0).toHaveLength(380);
      for (const r of Object.values(history.seasons[year]).flat()) {
        expect(r).toHaveLength(15);
        expect(Math.min(...r)).toBeGreaterThanOrEqual(0);
        expect(Math.min(...r.slice(5, 10))).toBeGreaterThan(100);
        expect(history.teams[Math.max(r[1], r[2])]).toBeTruthy();
      }
    }
  });

  it("hold back the newest season", () => {
    const { tuning, hidden } = holdBack(history);
    expect(Object.keys(hidden)).toEqual(["2025"]);
    expect(Object.keys(tuning)).toHaveLength(5);
  });

  it("show the bookmaker's cut: betting on everything loses", () => {
    for (const bet of ["home", "draw", "away", "over", "under"] as const) {
      const { roi } = testRule(rule({ bet }), history.seasons);
      expect(roi).toBeLessThan(-0.02);
      expect(roi).toBeGreaterThan(-0.12);
    }
  });

  it("rank you only on settled bets on real matches", () => {
    const bet = (matchId: string, status: string) =>
      ({ status, stake: 10, potentialReturn: 25, odds: 2.5, placedAt: "2026-01-01", legs: [{ matchId }] }) as unknown as PlacedBet;
    const board = (bets: PlacedBet[]) => buildLeaderboard(bets, "2025", history.seasons["2025"]);
    expect(board([bet("mock_1", "won"), bet("fd_1", "open")]).some((e) => e.isUser)).toBe(false);
    const entries = board([bet("fd_1", "won"), bet("mock_2", "lost")]);
    expect(entries[0]).toMatchObject({ isUser: true, bets: 1, per100: 150 });
    expect(entries).toHaveLength(10);
  });
});
