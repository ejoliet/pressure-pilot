"""Compare both implementations on synthetic, gapped data at every hour."""

import json
import math
import subprocess
from pathlib import Path

from standalone.outlook import outlook
from test_model import replay

root = Path(__file__).resolve().parents[1]
rows = {
    i: {
        "p": round(1005 + math.sin(i / 7) * 3 + math.sin(i / 41) * 6 + (i % 23) / 50, 2)
    }
    for i in range(950)
    if i not in (203, 204, 510, 704)
}
replay(rows)
series = [[k, r["p"]] for k, r in rows.items()]
run = subprocess.run(
    [
        "node",
        "-e",
        "const api=require('./web/engine.js');console.log(JSON.stringify(api.run(JSON.parse(require('fs').readFileSync(0,'utf8')))))",
    ],
    cwd=root,
    check=True,
    text=True,
    input=json.dumps(series),
    capture_output=True,
)
for r in json.loads(run.stdout):
    race = rows[r["t"]].get("race", {})
    for key in ["pred", "scores", "n", "leader"]:
        expected = race.get(key)
        if expected == [None] * 5:
            expected = None
        assert r.get(key) == expected, (r["t"], key, r.get(key), expected)
print(f"Identical predictions, scores and winners at {len(rows)} timestamps")

last = json.loads(run.stdout)[-1]
w = outlook(rows, last["t"], last["forecast"])
assert last["weather"]["changes"] == w["changes"]
print("Three outlook horizons agree")
