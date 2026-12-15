"""Weather interpretation of pressure tendencies. No precipitation inference."""

from heapq import nsmallest
from statistics import fmean

from .competition import MIN_CASES, NEIGHBORS, distance, features, quant


def condition(change, hours):
    if change is None:
        return "Collecting readings"
    threshold = {3: 1.5, 6: 2, 12: 3}[hours]
    if change <= -threshold:
        return "Unsettled weather possible"
    if change >= threshold:
        return "Clearing possible"
    return "Little change expected"


def outlook(rows, now, forecast):
    """Compute longer analog horizons independently of the three-hour contest."""
    x = features(rows, now)
    history = [rows.get(t, {}).get("p") for t in range(now - 24, now + 1)]
    fallback = forecast is None and None not in history[-4:]
    if fallback:
        forecast = quant((history[-1] - history[-4]) * 0.5)
    predictions = [forecast, None, None]
    if x is not None:
        matches = [[], []]
        for t in rows:
            if t > now - 6 or (old := features(rows, t)) is None:
                continue
            d = distance(x, old, now - t)
            for i, h in enumerate((6, 12)):
                if t + h > now or any(
                    rows.get(t + j, {}).get("p") is None for j in range(1, h + 1)
                ):
                    break
                matches[i].append((d, -t, rows[t + h]["p"] - rows[t]["p"]))
        for i, group in enumerate(matches, 1):
            if len(group) >= MIN_CASES:
                predictions[i] = quant(fmean(m[2] for m in nsmallest(NEIGHBORS, group)))
    return {
        "changes": predictions,
        "fallback": fallback,
        "history": history,
        "conditions": [
            condition(v, h) for v, h in zip(predictions, (3, 6, 12), strict=True)
        ],
    }
