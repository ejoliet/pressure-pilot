"""Walk-forward replay and live selection. No dependency on Home Assistant."""

from heapq import nsmallest
from math import floor, pi, sin

NAMES = ("Persistence", "Damped trend", "Linear fit", "Daily cycle", "Analog")
MIN_CASES = 72
NEIGHBORS = 40
WINDOW = 7 * 24
MIN_SCORES = 48
HISTORY = 180 * 24
TIDE = tuple(4 * sin(pi * h / 24) ** 2 for h in range(24))


def quant(x, digits=3):
    scale = 10**digits
    return floor(x * scale + 0.500000001) / scale


def features(rows, t):
    ps = [rows.get(t - i, {}).get("p") for i in range(7)]
    if None in ps:
        return None
    return ps[0] - ps[3], ps[3] - ps[6]


def distance(a, b, hours):
    return quant((a[0] - b[0]) ** 2 + 0.5 * (a[1] - b[1]) ** 2 + TIDE[hours % 24], 6)


def candidates(rows):
    """Index completed windows. The caller filters by target time on every forecast."""
    out = []
    for t in sorted(rows):
        if (x := features(rows, t)) is None:
            continue
        if any(rows.get(t + i, {}).get("p") is None for i in (1, 2, 3)):
            continue
        out.append((t, x, rows[t + 3]["p"] - rows[t]["p"]))
    return out


def estimate(rows, now, x, matches):
    if len(matches) < MIN_CASES:
        return None
    analog = sum(a[2] for a in nsmallest(NEIGHBORS, matches)) / NEIGHBORS
    # Least squares slope over 7 equally spaced hours, extrapolated three hours.
    fit = 3 * sum((3 - i) * rows[now - i]["p"] for i in range(7)) / 28
    daily = [
        delta
        for _, neg, delta in matches
        if (now + neg) % 24 == 0 and now + neg <= 28 * 24
    ]
    # If a particular hour is missing across all 28 days, predict no change.
    cycle = sum(daily) / len(daily) if daily else 0
    return [quant(v) for v in (0, x[0] * 0.5, fit, cycle, analog)]


def leaderboard(rows, now):
    totals = [0] * len(NAMES)
    count = live = 0
    for end in range(now - WINDOW + 1, now + 1):
        row = rows.get(end - 3, {})
        race = row.get("race")
        p = rows.get(end, {}).get("p")
        if race is None or p is None:
            continue
        actual = p - row["p"]
        count += 1
        live += int(race["live"])
        for j, guess in enumerate(race["pred"]):
            totals[j] += abs(actual - guess)
    scores = [quant(v / count) for v in totals] if count else [None] * len(NAMES)
    leader = (
        min(range(len(NAMES)), key=scores.__getitem__) if count >= MIN_SCORES else None
    )
    return scores, count, live, leader


def compete(rows, t, pred, live):
    scores, n, observed, leader = leaderboard(rows, t)
    rows[t]["race"] = {
        "pred": pred,
        "scores": scores,
        "leader": leader,
        "n": n,
        "live_n": observed,
        "live": live,
    }


def replay(rows):
    """Backfill missing competition records once. Never replace an issued forecast."""
    cases = candidates(rows)
    for t in sorted(rows):
        if "race" in rows[t] or (x := features(rows, t)) is None:
            continue
        matches = []
        for past, f, delta in cases:
            if past > t - 3:
                break
            if past >= t - HISTORY + 6:
                matches.append((distance(x, f, t - past), -past, delta))
        if (pred := estimate(rows, t, x, matches)) is not None:
            compete(rows, t, pred, False)


def report(rows, now):
    race = rows.get(now, {}).get("race")
    scores, n, observed, leader = leaderboard(rows, now)
    active = (
        NAMES[leader]
        if leader is not None and race
        else ("Warming up" if race else "Waiting")
    )
    data = {"leader": active, "matched": n, "live_count": observed}
    data.update({f"error_{i}": score for i, score in enumerate(scores)})
    trend = []
    daily = []
    for t in range(now - 24 * 29, now + 1, 24):
        old = rows.get(t, {}).get("race")
        daily.append(old["leader"] if old else None)
        trend.append(old["scores"] if old else [None] * len(NAMES))
    data["board"] = {
        "models": list(NAMES),
        "scores": scores,
        "matched": n,
        "live": observed,
        "predictions": race["pred"] if race else [None] * len(NAMES),
        "leader": leader if race else None,
        "trend": trend,
        "daily": daily,
        "hour": now,
        "pressure": rows.get(now, {}).get("p"),
        "minimum": MIN_SCORES,
    }
    return data
