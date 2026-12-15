const assert = require("node:assert/strict");
const { parse, run } = require("../web/engine.js");
const date = "2026-01-01T00:00:00Z";
const csv =
  "entity_id,state,last_changed\r\nsensor.desk,100000," +
  date +
  "\r\nsensor.desk,100200,2026-01-01T00:35:00Z";
assert.equal(parse(csv, "", "Pa").series[0][1], 1001);
assert.equal(
  parse(
    JSON.stringify([
      [
        {
          entity_id: "sensor.desk",
          state: "100.7",
          attributes: { unit_of_measurement: "kPa" },
          last_changed: date,
        },
      ],
    ]),
    "",
    "hPa",
  ).series[0][1],
  1007,
);
assert.equal(
  parse(
    JSON.stringify({
      statistics: { "sensor.desk": [{ start: date, mean: 999 }] },
    }),
    "",
    "hPa",
  ).series[0][1],
  999,
);
assert.throws(() =>
  parse("timestamp,pressure\nunknown,unavailable", "", "hPa"),
);
assert.equal(run([[0, 1000]])[0].scores, undefined);
const series = Array.from({ length: 250 }, (_, i) => [i, 1000 + i * 0.05]);
const result = run(series);
assert.equal(result.at(-1).leader, 2);
assert.equal(result[129].leader, undefined);
assert.equal(result[130].leader, 2);
assert.deepEqual(result.slice(0, 179), run(series.slice(0, 180)).slice(0,179));
console.log("File import and causality tests passed");
