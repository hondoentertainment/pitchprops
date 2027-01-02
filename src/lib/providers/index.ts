import type { Match, MatchScore } from "@/lib/types";
import { getFootballDataMatches, getFootballDataScores, getFootballDataSeason } from "./footballdata";
import { getMockMatches, getMockScores } from "./mock";
import { getLiveMatches, getLiveScores } from "./theoddsapi";

export interface MatchesResult {
  matches: Match[];
  source: "live" | "mock";
  /** Where live fixtures and odds came from, for the credit line. */
  credit?: { name: string; url: string };
  note?: string;
}

export interface ScoresResult {
  scores: MatchScore[];
  source: "live" | "mock";
}

const FOOTBALL_DATA = { name: "football-data.co.uk", url: "https://www.football-data.co.uk" };
const THE_ODDS_API = { name: "The Odds API", url: "https://the-odds-api.com" };

function resolveLeagues(): string[] {
  return (process.env.ODDS_LEAGUES || "soccer_epl,soccer_uefa_champs_league")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** ODDS_PROVIDER=mock turns every live source off. */
const demoOnly = () => process.env.ODDS_PROVIDER?.toLowerCase() === "mock";
const oddsApiKey = () => process.env.ODDS_API_KEY?.trim();

/**
 * Upcoming matches: The Odds API when a key is set, then football-data.co.uk, then demo
 * matches, so there is always something to bet on.
 */
export async function fetchMatches(): Promise<MatchesResult> {
  if (demoOnly()) return { matches: getMockMatches(), source: "mock", note: "Showing demo matches." };

  const apiKey = oddsApiKey();
  if (apiKey) {
    const region = process.env.ODDS_REGION || "eu";
    const matches = await getLiveMatches({ apiKey, leagues: resolveLeagues(), region });
    if (matches.length) return { matches, source: "live", credit: THE_ODDS_API };
  }

  const matches = await getFootballDataMatches();
  if (matches?.length) return { matches, source: "live", credit: FOOTBALL_DATA };

  return {
    matches: getMockMatches(),
    source: "mock",
    note: matches
      ? "No real fixtures are listed right now. New ones arrive on Tuesdays and Fridays. Until then these are demo matches with made-up results."
      : "Real fixtures can't be loaded right now, so these are demo matches with made-up results.",
  };
}

/**
 * Final scores for settling bets. Every source is included, because an open bet may come from
 * a source that isn't the one showing matches today. Demo scores only match demo fixtures.
 */
export async function fetchScores(): Promise<ScoresResult> {
  const demo = getMockScores();
  if (demoOnly()) return { scores: demo, source: "mock" };

  const apiKey = oddsApiKey();
  const live = await Promise.all([
    apiKey ? getLiveScores({ apiKey, leagues: resolveLeagues() }) : [],
    getFootballDataScores(),
  ]);
  const scores = live.flat();
  return { scores: [...scores, ...demo], source: scores.length ? "live" : "mock" };
}

/** This season's results with odds, for the strategy lab. */
export async function fetchSeason() {
  return demoOnly() ? null : getFootballDataSeason();
}
