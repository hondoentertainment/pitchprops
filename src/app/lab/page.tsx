"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useMatches } from "@/components/MatchesProvider";
import {
  BETS,
  DEFAULT_RULE,
  LEAGUES,
  holdBack,
  luckAfter,
  outcomeFor,
  ruleFromQuery,
  ruleToQuery,
  seasonLabel,
  testRule,
  type BetKind,
  type Rule,
  type TestResult,
} from "@/lib/lab";
import { formatKickoff } from "@/lib/format";
import { useHistory } from "@/lib/use-history";
import { isDemoMatch, type Match } from "@/lib/types";

const signed = (n: number, digits = 1) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(digits)}`;
const percent = (p: number) => (p < 0.01 ? "under 1%" : p > 0.99 ? "over 99%" : `${Math.round(p * 100)}%`);
const tone = (n: number) => (n >= 0 ? "text-pitch-300" : "text-accent-loss");
const field = "min-h-11 w-full rounded-xl border border-ink-600 bg-ink-750 px-3 text-sm text-white";

/** The odds the rule would take in an upcoming match, or null if it passes. */
function fits(rule: Rule, match: Match): { label: string; price: number } | null {
  if (rule.league !== "all" && match.leagueKey !== `fd_${rule.league}`) return null;
  const result = match.markets.find((m) => m.id === "1x2")?.selections ?? [];
  const goals = match.markets.find((m) => m.id === "totals")?.selections ?? [];
  const prices = [
    ...["home", "draw", "away"].map((id) => result.find((s) => s.id === id)),
    ...["over_2.5", "under_2.5"].map((id) => goals.find((s) => s.id === id)),
  ];
  const pick = prices[outcomeFor(rule.bet, prices.map((p) => p?.price ?? Infinity))];
  if (!pick || pick.price < rule.min || pick.price > rule.max) return null;
  return { label: [pick.label, pick.sublabel].filter(Boolean).join(" "), price: pick.price };
}

function Stat({ label, value, className = "" }: { label: string; value: string; className?: string }) {
  return (
    <div>
      <div className="text-xs text-ink-300">{label}</div>
      <div className={`text-xl font-bold tabular-nums ${className}`}>{value}</div>
    </div>
  );
}

function SeasonBars({ result }: { result: TestResult }) {
  const top = Math.max(1, ...result.seasons.map((s) => Math.abs(s.profit)));
  return (
    <ul className="space-y-2">
      {result.seasons.map((s) => (
        <li key={s.season} className="grid grid-cols-[4.5rem_1fr_9rem] items-center gap-3 text-sm">
          <span className="text-ink-300">{seasonLabel(s.season)}</span>
          <span className="relative h-3" aria-hidden>
            <span className="absolute inset-y-0 left-1/2 w-px bg-ink-500" />
            <span
              className={`absolute inset-y-0 rounded-sm ${s.profit >= 0 ? "left-1/2 bg-pitch-400" : "right-1/2 bg-accent-loss"}`}
              style={{ width: `${(Math.abs(s.profit) / top) * 50}%` }}
            />
          </span>
          <span className="text-right tabular-nums">
            <span className="font-semibold">{signed(s.profit)}</span>{" "}
            <span className="text-ink-300">in {s.bets.toLocaleString()} bets</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function Verdict({ tuned, hidden, tries }: { tuned: TestResult; hidden: TestResult; tries: number }) {
  if (!hidden.bets) return <p>The rule found nothing to bet on that season.</p>;
  const luck = luckAfter(tuned.luck, tries);
  if (hidden.roi <= 0 && tuned.roi > 0)
    return <p>The profit didn&apos;t last. That usually means the rule fitted old results by luck, and had no real edge.</p>;
  if (hidden.roi <= 0) return <p>Still a loss. Each price includes the bookmaker&apos;s cut, and this rule doesn&apos;t beat it.</p>;
  if (tuned.roi > 0 && luck < 0.05 && hidden.luck < 0.2)
    return <p>It held up. That&apos;s rare, and worth following with play money. One more season would tell you more.</p>;
  return <p>It made money here, but a rule with no edge would do this well {percent(hidden.luck)} of the time. Don&apos;t trust it yet.</p>;
}

export default function LabPage() {
  const { history, current, failed } = useHistory();
  const { matches } = useMatches();
  const [rule, setRule] = useState<Rule>(DEFAULT_RULE);
  const [tried, setTried] = useState<string[]>([]);
  const [revealed, setRevealed] = useState<string | null>(null);
  const query = ruleToQuery(rule);

  useEffect(() => {
    // A shared link carries the rule. The server can't see it on a static page.
    const saved = window.location.search;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved) setRule(ruleFromQuery(saved));
  }, []);

  const change = (next: Partial<Rule>) => {
    const updated = { ...rule, ...next };
    setRule(updated);
    setTried((t) => [...new Set([...t, query, ruleToQuery(updated)])]);
    window.history.replaceState(null, "", `/lab?${ruleToQuery(updated)}`);
  };

  const split = useMemo(() => (history ? holdBack(history) : null), [history]);
  const tuned = useMemo(() => split && testRule(rule, split.tuning), [split, rule]);
  const hidden = useMemo(() => split && testRule(rule, split.hidden), [split, rule]);
  const now = useMemo(() => current && testRule(rule, current.seasons), [current, rule]);
  const next = useMemo(
    () =>
      matches
        .filter((m) => !isDemoMatch(m.id))
        .flatMap((m) => {
          const pick = fits(rule, m);
          return pick ? [{ match: m, pick }] : [];
        }),
    [matches, rule]
  );

  const tries = Math.max(1, tried.length);
  const shown = revealed === query;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Strategy lab</h1>
        <p className="mt-1 max-w-2xl text-sm text-ink-300">
          Think you know a bet that pays? Set a rule and see what it would have made on real odds and results, staking 1 PC each time. The newest season stays hidden until you&apos;re ready.
        </p>
      </div>

      <form className="card grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(e) => e.preventDefault()}>
        <label className="text-sm">
          <span className="mb-1 block text-ink-300">Bet on</span>
          <select className={field} value={rule.bet} onChange={(e) => change({ bet: e.target.value as BetKind })}>
            {Object.entries(BETS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-ink-300">League</span>
          <select className={field} value={rule.league} onChange={(e) => change({ league: e.target.value })}>
            <option value="all">All 11 leagues</option>
            {Object.entries(LEAGUES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-ink-300">Odds from</span>
          <select className={field} value={rule.min} onChange={(e) => change({ min: Number(e.target.value), max: Math.max(rule.max, Number(e.target.value)) })}>
            {[...new Set([1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5, 7, 10, rule.min])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n === 1 ? "Any" : n.toFixed(2)}</option>)}
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-ink-300">Odds up to</span>
          <select className={field} value={rule.max} onChange={(e) => change({ max: Number(e.target.value), min: Math.min(rule.min, Number(e.target.value)) })}>
            {[...new Set([1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5, 7, 10, 100, rule.max])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n === 100 ? "Any" : n.toFixed(2)}</option>)}
          </select>
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm sm:col-span-2 lg:col-span-4">
          <input type="checkbox" className="h-5 w-5 accent-pitch-500" checked={rule.best} onChange={(e) => change({ best: e.target.checked })} />
          Shop around for the best price of about 17 bookmakers
        </label>
      </form>

      {failed && <p className="text-accent-loss" role="alert">The past seasons couldn&apos;t be loaded. Reload the page to try again.</p>}
      {!failed && !tuned && <div className="card h-64 animate-pulse" role="status" aria-label="Loading past seasons" />}

      {tuned && hidden && split && (
        <>
          <section className="card space-y-5 p-4" aria-label="Result">
            <h2 className="font-semibold">
              {seasonLabel(Object.keys(split.tuning)[0])} to {seasonLabel(Object.keys(split.tuning).at(-1)!)}
            </h2>
            {tuned.bets === 0 ? (
              <p className="text-sm text-ink-300">No match fits this rule. Widen the odds.</p>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <Stat label="Return per 100 PC" value={signed(tuned.roi * 100)} className={tone(tuned.roi)} />
                  <Stat label="Bets won" value={`${((tuned.wins / tuned.bets) * 100).toFixed(0)}% of ${tuned.bets.toLocaleString()}`} />
                  <Stat label="Average odds" value={tuned.averageOdds.toFixed(2)} />
                  <Stat label="Worst losing run" value={`${tuned.worstRun} bets`} />
                </div>
                <SeasonBars result={tuned} />
                <p className="text-sm text-ink-300">
                  A rule with no edge would do this well {percent(tuned.luck)} of the time.
                  {tries > 1 && ` You've tried ${tries} rules, so the chance that one of them looks this good by luck is ${percent(luckAfter(tuned.luck, tries))}.`}
                </p>
              </>
            )}
          </section>

          {tuned.bets > 0 && (
            <section className="card space-y-4 p-4" aria-label="The real test">
              <h2 className="font-semibold">The real test: {seasonLabel(Object.keys(split.hidden)[0])}</h2>
              {shown ? (
                <div className="space-y-4" aria-live="polite">
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                    <Stat label="Return per 100 PC" value={signed(hidden.roi * 100)} className={tone(hidden.roi)} />
                    <Stat label="Bets won" value={hidden.bets ? `${((hidden.wins / hidden.bets) * 100).toFixed(0)}% of ${hidden.bets.toLocaleString()}` : "None"} />
                  </div>
                  <div className="text-sm"><Verdict tuned={tuned} hidden={hidden} tries={tries} /></div>
                  {hidden.last.length > 0 && history && (
                    <details>
                      <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold">The last {hidden.last.length} bets</summary>
                      <ul className="divide-y divide-ink-700 text-sm">
                        {hidden.last.map((b) => (
                          <li key={`${b.league}-${b.row[1]}-${b.row[2]}`} className="flex flex-wrap justify-between gap-x-4 py-2">
                            <span>{history.teams[b.row[1]]} {b.row[3]}–{b.row[4]} {history.teams[b.row[2]]}</span>
                            <span className="tabular-nums text-ink-300">
                              {[history.teams[b.row[1]], "Draw", history.teams[b.row[2]], "Over 2.5", "Under 2.5"][b.outcome]} at {b.price.toFixed(2)}, {b.won ? "won" : "lost"}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </div>
              ) : (
                <>
                  <p className="text-sm text-ink-300">These matches played no part in the numbers above. Happy with your rule? See if it still works.</p>
                  <button type="button" className="btn-primary" onClick={() => setRevealed(query)}>Test my rule</button>
                </>
              )}
            </section>
          )}

          <section className="card space-y-3 p-4" aria-label="This week">
            <h2 className="font-semibold">Use it now</h2>
            {now && now.bets > 0 && (
              <p className="text-sm">
                This season so far: <span className={`font-semibold ${tone(now.roi)}`}>{signed(now.roi * 100)}</span> per 100 PC over {now.bets.toLocaleString()} bets.
              </p>
            )}
            {next.length ? (
              <ul className="divide-y divide-ink-700 text-sm">
                {next.slice(0, 12).map(({ match, pick }) => (
                  <li key={match.id}>
                    <Link href={`/match/${match.id}`} className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 py-2 hover:text-pitch-300">
                      <span>{match.home.name} v {match.away.name} <span className="text-ink-300">{formatKickoff(match.commenceTime)}</span></span>
                      <span className="font-semibold tabular-nums">{pick.label} at {pick.price.toFixed(2)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-300">No upcoming real match fits this rule right now.</p>
            )}
            {next.length > 12 && <p className="text-sm text-ink-300">And {next.length - 12} more.</p>}
          </section>
        </>
      )}

      <p className="text-xs text-ink-300">
        Odds are Bet365&apos;s before each match, from <a className="underline" href="https://www.football-data.co.uk">football-data.co.uk</a>, collected by{" "}
        <a className="underline" href="https://github.com/xgabora/Club-Football-Match-Data-2000-2025">xgabora</a>. The best price assumes you could bet with every bookmaker. Play money only, and no rule here is betting advice.
      </p>
    </div>
  );
}
