import { isDemoMatch, type PlacedBet } from "@/lib/types";
import { computeStats } from "@/lib/stats";
import { DEFAULT_RULE, testRule, type Rule, type Season } from "@/lib/lab";

export interface LeaderboardEntry {
  name: string;
  avatar: string;
  detail: string;
  bets: number;
  winRate: number;
  /** Profit for every 100 staked. */
  per100: number;
  isUser: boolean;
  rule?: Rule;
}

const rule = (r: Partial<Rule>): Rule => ({ ...DEFAULT_RULE, ...r });

const STRATEGIES: { name: string; avatar: string; detail: string; rule: Rule }[] = [
  { name: "Home Bird", avatar: "🏟️", detail: "Every home team", rule: rule({ bet: "home" }) },
  { name: "Draw Every Time", avatar: "🤝", detail: "Every match to be a draw", rule: rule({ bet: "draw" }) },
  { name: "Road Trip", avatar: "🚌", detail: "Every away team", rule: rule({ bet: "away" }) },
  { name: "Safe Hands", avatar: "🧤", detail: "Favorites at 1.50 or shorter", rule: rule({ bet: "favorite", max: 1.5 }) },
  { name: "The Chalk", avatar: "👑", detail: "Every favorite", rule: rule({ bet: "favorite" }) },
  { name: "Giant Killer", avatar: "🪓", detail: "Underdogs at 5.00 or longer", rule: rule({ bet: "underdog", min: 5 }) },
  { name: "Goal Rush", avatar: "🔥", detail: "Over 2.5 goals every match", rule: rule({ bet: "over" }) },
  { name: "Park the Bus", avatar: "🧱", detail: "Under 2.5 goals every match", rule: rule({ bet: "under" }) },
  { name: "Bargain Hunter", avatar: "🛒", detail: "Every favorite, at the best price around", rule: rule({ bet: "favorite", best: true }) },
];

/** You against simple strategies, which bet on every match they like in one real season. */
export function buildLeaderboard(userBets: PlacedBet[], year: string, season: Season): LeaderboardEntry[] {
  const entries: LeaderboardEntry[] = STRATEGIES.map((s) => {
    const r = testRule(s.rule, { [year]: season });
    return {
      name: s.name,
      avatar: s.avatar,
      detail: s.detail,
      bets: r.bets,
      winRate: r.bets ? r.wins / r.bets : 0,
      per100: r.roi * 100,
      isUser: false,
      rule: s.rule,
    };
  });

  // Demo matches have made-up results, so they don't count here.
  const you = computeStats(userBets.filter((b) => !b.legs.some((l) => isDemoMatch(l.matchId))));
  if (you.settledBets) {
    entries.push({
      name: "You",
      avatar: "🫵",
      detail: "Your settled bets on real matches",
      bets: you.settledBets,
      winRate: you.winRate,
      per100: you.roi * 100,
      isUser: true,
    });
  }
  return entries.sort((a, b) => b.per100 - a.per100);
}
