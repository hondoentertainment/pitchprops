"""Builds public/data/history.json, the past seasons the strategy lab tests rules on.

    curl -LO https://raw.githubusercontent.com/xgabora/Club-Football-Match-Data-2000-2025/main/data/Matches.csv
    python3 scripts/build_history.py Matches.csv

Run it once each summer, after moving LAST to the season that just finished.
"""
import csv
import datetime
import json
import pathlib
import sys

FIRST, LAST = 2020, 2025  # the seasons that start in these summers
DIVISIONS = "E0 E1 E2 E3 SP1 I1 D1 F1 N1 B1 P1".split()
ODDS = "OddHome OddDraw OddAway Over25 Under25".split()
BEST = "MaxHome MaxDraw MaxAway MaxOver25 MaxUnder25".split()


def cents(row, names):
    try:
        values = [round(float(row[n]) * 100) for n in names]
    except ValueError:
        return None
    return values if min(values) > 100 else None


def main(source):
    seasons = {}
    teams = {}
    skipped = bad = 0
    with open(source, newline="", encoding="utf-8") as f:
        for row in sorted(csv.DictReader(f), key=lambda r: r["MatchDate"]):
            if row["Division"] not in DIVISIONS:
                continue
            day = datetime.date.fromisoformat(row["MatchDate"])
            season = day.year - (day.month < 7)
            # 2019-20 finished late, in July and August 2020.
            if not FIRST <= season <= LAST or day < datetime.date(2020, 8, 5):
                continue
            odds, best = cents(row, ODDS), cents(row, BEST)
            if not odds or row["FTHome"] == "" or row["FTAway"] == "":
                skipped += 1
                continue
            best = [max(pair) for pair in zip(odds, best or odds)]
            # A typing mistake in one bookmaker's price shows up as free money. Ignore those.
            for part in (slice(0, 3), slice(3, 5)):
                if sum(100 / b for b in best[part]) < 0.95:
                    best[part] = odds[part]
                    bad += 1
            ids = [teams.setdefault(row[k], len(teams)) for k in ("HomeTeam", "AwayTeam")]
            rows = seasons.setdefault(season, {}).setdefault(row["Division"], [])
            rows.append([
                (day - datetime.date(season, 7, 1)).days, *ids, int(float(row["FTHome"])), int(float(row["FTAway"])),
                *odds, *[b - o for b, o in zip(best, odds)],
            ])
    out = pathlib.Path(__file__).parent.parent / "public/data/history.json"
    out.write_text(json.dumps({"teams": list(teams), "seasons": seasons}, separators=(",", ":"), ensure_ascii=False))
    count = sum(len(r) for s in seasons.values() for r in s.values())
    print(f"{count} matches, {skipped} without odds left out, {bad} bad best prices ignored, {out.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main(sys.argv[1])
