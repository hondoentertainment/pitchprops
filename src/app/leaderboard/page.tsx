"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useStore } from "@/lib/store";
import { buildLeaderboard } from "@/lib/leaderboard";
import { ruleToQuery, seasonLabel } from "@/lib/lab";
import { useHistory } from "@/lib/use-history";

const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)}`;

export default function LeaderboardPage() {
  const hydrated = useStore((s) => s.hydrated);
  const bets = useStore((s) => s.bets);
  const { history, current, failed } = useHistory();

  const board = useMemo(() => {
    if (!history || current === undefined) return null;
    const source = current ?? history;
    const year = Object.keys(source.seasons).sort().at(-1)!;
    return { year, entries: buildLeaderboard(bets, year, source.seasons[year]) };
  }, [history, current, bets]);

  const yourRank = board ? board.entries.findIndex((e) => e.isUser) + 1 : 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Leaderboard</h1>
        <p className="max-w-2xl text-sm text-ink-300">
          Can you beat a simple strategy? Each one bets the same stake on every match it likes, at real odds with real results
          {board && ` from ${seasonLabel(board.year)}${current ? " so far" : ""}`}. Ranked by profit for every 100 PC staked.
        </p>
      </div>

      {failed && <p className="text-accent-loss" role="alert">The results couldn&apos;t be loaded. Reload the page to try again.</p>}
      {!failed && (!hydrated || !board) && <div className="card h-64 animate-pulse" role="status" aria-label="Loading leaderboard" />}

      {hydrated && board && (
        <>
          <p className="card p-4 text-sm">
            {yourRank ? (
              <>You&apos;re <strong>number {yourRank}</strong> of {board.entries.length}.</>
            ) : (
              <>You join the board when your first bet on a real match settles. <Link href="/" className="font-semibold text-pitch-300 underline">Find a match</Link></>
            )}
          </p>
          <ol className="card divide-y divide-ink-700 overflow-hidden">
            {board.entries.map((e, i) => (
              <li key={e.name} className={`flex items-center gap-3 px-4 py-3 ${e.isUser ? "bg-pitch-500/10" : ""}`}>
                <span className="w-6 shrink-0 font-bold tabular-nums text-ink-300">{i + 1}</span>
                <span className="text-xl" aria-hidden>{e.avatar}</span>
                <span className="min-w-0 flex-1">
                  {e.rule ? (
                    <Link href={`/lab?${ruleToQuery(e.rule)}`} className="font-semibold hover:text-pitch-300">{e.name}</Link>
                  ) : (
                    <span className="font-semibold text-pitch-300">{e.name}</span>
                  )}
                  <span className="block text-xs text-ink-300">{e.detail}. Won {Math.round(e.winRate * 100)}% of {e.bets.toLocaleString()}.</span>
                </span>
                <span className={`font-bold tabular-nums ${e.per100 >= 0 ? "text-pitch-300" : "text-accent-loss"}`}>{signed(e.per100)}</span>
              </li>
            ))}
          </ol>
          <p className="text-sm text-ink-300">Got a better idea? <Link href="/lab" className="font-semibold text-pitch-300 underline">Test it in the strategy lab</Link></p>
        </>
      )}
    </div>
  );
}
