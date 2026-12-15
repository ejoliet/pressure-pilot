"""Offline analog forecasts. Times are integer UTC hours. No Home Assistant imports."""

from heapq import nsmallest
from statistics import fmean

from .competition import (
    HISTORY,
    NEIGHBORS,
    compete,
    distance,
    estimate,
    features,
    report,
)
from .outlook import outlook


def pressure(value, unit):
    """Reject missing, nonfinite or implausible station pressure."""
    scale = {
        "hpa": 1,
        "mb": 1,
        "mbar": 1,
        "pa": 0.01,
        "kpa": 10,
        "inhg": 33.86389,
        "mmhg": 1.333224,
        "bar": 1000,
    }
    try:
        p = float(value) * scale[str(unit).strip().lower()]
    except (ValueError, KeyError, TypeError):
        return None
    return p if 450 <= p <= 1100 else None


def direction(delta):
    if delta <= -1.5:
        return "falling"
    if delta >= 1.5:
        return "rising"
    return "little change"


def wet(rows, t):
    """Whether the detector was on at any time in the three following hours."""
    observations = [rows.get(t + i, {}).get("wet") for i in (1, 2, 3)]
    if True in observations:
        return True
    return None if None in observations else False


def predict(rows, now):
    """Only completed historical windows are eligible, even in a replay."""
    result = {"outlook": "collecting"}
    if (x := features(rows, now)) is None:
        return result
    cases, labeled, wet_days = [], [], set()
    for t in rows:
        if not now - HISTORY <= t <= now - 3:
            continue
        if (past := features(rows, t)) is None:
            continue
        future = [rows.get(t + i, {}).get("p") for i in (1, 2, 3)]
        if None in future:
            continue
        d = distance(x, past, now - t)
        cases.append((d, -t, future[-1] - rows[t]["p"]))
        if (label := wet(rows, t)) is not None:
            labeled.append((d, -t, int(label)))
            for h in range(t + 1, t + 4):
                if rows[h].get("wet") is True:
                    wet_days.add(h // 24)

    result.update(cases=len(cases), wet_days=len(wet_days), rain_cases=len(labeled))
    if (models := estimate(rows, now, x, cases)) is not None:
        result.update(forecast=models[4], outlook=direction(models[4]), models=models)
    # Five distinct wet UTC dates is a warm-up gate, not a skill guarantee.
    if (
        len(labeled) >= 168
        and len(wet_days) >= 5
        and sum(1 for _, _, y in labeled if not y) >= 48
    ):
        base = fmean(item[2] for item in labeled)
        hits = sum(item[2] for item in nsmallest(NEIGHBORS, labeled))
        result.update(
            rain=round(100 * (hits + 10 * base) / (NEIGHBORS + 10), 1), base=base
        )
    return result


def summarize(rows, now):
    """Evaluate saved live forecasts after their target time, never retroactively fit."""
    data = dict(rows.get(now, {}).get("issued", {}))
    data.update(report(rows, now))
    p = rows.get(now, {}).get("p")
    old = rows.get(now - 3, {}).get("p")
    if p is not None and old is not None:
        data["change"] = round(p - old, 2)
    if p is None:
        data["outlook"] = "waiting for pressure"
    errors, flat, brier, baseline = [], [], [], []
    for t in range(now - 30 * 24, now - 2):
        row = rows.get(t, {})
        pred = row.get("issued", {})
        end = rows.get(t + 3, {}).get("p")
        if "forecast" in pred and end is not None:
            actual = end - row["p"]
            errors.append(abs(actual - pred["forecast"]))
            flat.append(abs(actual))
        if "rain" in pred and (y := wet(rows, t)) is not None:
            brier.append((pred["rain"] / 100 - y) ** 2)
            baseline.append((pred["base"] - y) ** 2)
    data.update(verified=len(errors), rain_verified=len(brier))
    if errors:
        data.update(mae=round(fmean(errors), 3), flat_mae=round(fmean(flat), 3))
    if brier:
        data.update(brier=round(fmean(brier), 4), base_brier=round(fmean(baseline), 4))
    weather = outlook(rows, now, data.get("forecast"))
    data["board"].update(weather=weather, wet_chance=data.get("rain"))
    for hours, label in zip((3, 6, 12), weather["conditions"], strict=True):
        data[f"weather_{hours}"] = label
    return data


def record(rows, now, p, observed):
    """One observation per hour. Never replace a forecast with hindsight."""
    if now in rows and "issued" in rows[now]:
        return summarize(rows, now)
    for key in list(rows):
        if key < now - HISTORY or key > now:
            del rows[key]
    rows[now] = {"p": p, "wet": observed}
    issued = rows[now]["issued"] = predict(rows, now)
    if (models := issued.pop("models", None)) is not None:
        compete(rows, now, models, True)
        winner = rows[now]["race"]["leader"]
        # Retain the v0.1 analog forecast while scoring enough windows to switch.
        chosen = models[4 if winner is None else winner]
        issued.update(forecast=chosen, outlook=direction(chosen))
    return summarize(rows, now)
