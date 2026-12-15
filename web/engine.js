// No dependencies. Input is Home Assistant CSV, REST history, statistics or hourly samples.
function engine() {
  const scales = {
    hpa: 1,
    mb: 1,
    mbar: 1,
    pa: 0.01,
    kpa: 10,
    bar: 1000,
    inhg: 33.86389,
    mmhg: 1.333224,
  };
  const quant = (x, k = 1000) => Math.floor(x * k + 0.500000001) / k;
  function csv(text) {
    const first = text.split(/\r?\n/, 1)[0],
      sep = first.includes(";") ? ";" : first.includes("\t") ? "\t" : ",";
    let fields = [],
      row = [],
      cell = "",
      quoted = false,
      out = [];
    for (let i = 0; i <= text.length; i++) {
      const c = text[i] ?? "\n";
      if (c === '"') {
        if (quoted && text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = !quoted;
      } else if (!quoted && (c === sep || c === "\n")) {
        row.push(cell.trim());
        cell = "";
        if (c === "\n") {
          if (!fields.length)
            fields = row.map((s) => s.toLowerCase().replaceAll(" ", "_"));
          else if (row.length > 1)
            out.push(Object.fromEntries(fields.map((s, j) => [s, row[j]])));
          row = [];
        }
      } else cell += c;
    }
    if (quoted) throw Error("Unclosed CSV quote.");
    return out;
  }
  function parse(text, entity, unit) {
    text = text.trim();
    let a = /^[\[{]/.test(text) ? JSON.parse(text) : csv(text);
    a = a?.result?.response ?? a?.response ?? a;
    if (a?.statistics)
      a = Object.entries(a.statistics).flatMap(([id, arr]) =>
        arr.map((r) => ({ ...r, entity_id: id })),
      );
    if (!Array.isArray(a))
      throw Error(
        "Use a History CSV or JSON array, or a Recorder statistics response.",
      );
    a = a.flat();
    const ids = [...new Set(a.map((r) => r?.entity_id).filter(Boolean))];
    if (ids.length > 1 && !entity) return { ids };
    if (entity && ids.length && !ids.includes(entity))
      throw Error("That sensor was not found in this file.");
    const buckets = new Map();
    let invalid = 0;
    for (const r of a) {
      if (!r || (r.entity_id && entity && r.entity_id !== entity)) continue;
      const raw =
        r.last_changed ??
        r.last_updated ??
        r.start ??
        r.timestamp ??
        r.datetime ??
        r.time ??
        r.date;
      const stamp = /^\d{10,13}$/.test(raw)
        ? +raw * (+raw < 1e11 ? 1000 : 1)
        : Date.parse(raw);
      const t = Math.floor(stamp / 3600000);
      const v =
        Number(r.state ?? r.mean ?? r.pressure ?? r.pressure_hpa ?? r.value) *
        scales[
          String(
            r.unit_of_measurement ||
              r.attributes?.unit_of_measurement ||
              r.unit ||
              unit,
          ).toLowerCase()
        ];
      if (!Number.isFinite(t) || !(v >= 450 && v <= 1100)) {
        invalid++;
        continue;
      }
      const b = buckets.get(t) ?? [0, 0];
      b[0] += v;
      b[1]++;
      buckets.set(t, b);
    }
    if (!buckets.size)
      throw Error(
        "No valid pressure readings. Check the timestamp, pressure column and selected units.",
      );
    const sorted = [...buckets].sort((a, b) => a[0] - b[0]),
      last = sorted.at(-1)[0];
    const series = sorted
      .filter(([t]) => t >= last - 4320)
      .map(([t, [s, n]]) => [t, s / n]);
    return {
      series,
      invalid,
      trimmed: sorted.length - series.length,
      name: entity || ids[0] || "Imported pressure",
    };
  }
  function run(series) {
    const p = new Map(series),
      examples = [],
      out = [],
      known = new Map(),
      tide = Array.from(
        { length: 24 },
        (_, i) => 4 * Math.sin((Math.PI * i) / 24) ** 2,
      );
    for (const [t, v] of series) {
      const r = { t, v },
        ps = Array.from({ length: 7 }, (_, i) => p.get(t - i));
      out.push(r);
      known.set(t, r);
      const past = known.get(t - 3);
      if (past?.x && p.has(t - 1) && p.has(t - 2))
        examples.push([t - 3, past.x, v - past.v]);
      if (ps.includes(undefined)) continue;
      const x = (r.x = [v - ps[3], ps[3] - ps[6]]);
      if (examples.length < 72) continue;
      const near = [],
        daily = [];
      for (const [h, y, d] of examples) {
        const gap = t - h;
        if (gap % 24 === 0 && gap <= 672) daily.push(d);
        const dist = quant(
          (x[0] - y[0]) ** 2 + 0.5 * (x[1] - y[1]) ** 2 + tide[gap % 24],
          1e6,
        );
        if (near.length === 40 && dist > near[39][0]) continue;
        let k = near.length;
        while (k && near[k - 1][0] >= dist) k--;
        near.splice(k, 0, [dist, d]);
        if (near.length > 40) near.pop();
      }
      const fit = (3 * ps.reduce((s, z, i) => s + (3 - i) * z, 0)) / 28;
      r.pred = [
        0,
        x[0] * 0.5,
        fit,
        daily.reduce((s, z) => s + z, 0) / (daily.length || 1),
        near.reduce((s, z) => s + z[1], 0) / 40,
      ].map((z) => quant(z));
      let n = 0;
      const totals = [0, 0, 0, 0, 0];
      for (let end = t - 167; end <= t; end++) {
        const before = known.get(end - 3);
        if (!before?.pred || !p.has(end)) continue;
        const delta = p.get(end) - before.v;
        n++;
        before.pred.forEach((z, i) => (totals[i] += Math.abs(delta - z)));
      }
      r.n = n;
      if (n) r.scores = totals.map((z) => quant(z / n));
      if (n >= 48) r.leader = r.scores.indexOf(Math.min(...r.scores));
      r.forecast = r.pred[r.leader ?? 4];
    }
    const last = out.at(-1);
    if (last) {
      const history = Array.from(
        { length: 25 },
        (_, i) => p.get(last.t - 24 + i) ?? null,
      );
      const fallback =
        last.forecast == null && history.slice(-4).every(Number.isFinite);
      const changes = [
        fallback
          ? quant((last.v - history.at(-4)) / 2)
          : (last.forecast ?? null),
      ];
      for (const h of [6, 12]) {
        const cases = [];
        if (last.x)
          for (const [t, x] of examples) {
            if (t + h > last.t) break;
            let complete = true;
            for (let j = 4; j <= h; j++)
              if (!p.has(t + j)) {
                complete = false;
                break;
              }
            if (!complete) continue;
            const dist = quant(
              (last.x[0] - x[0]) ** 2 +
                0.5 * (last.x[1] - x[1]) ** 2 +
                tide[(last.t - t) % 24],
              1e6,
            );
            cases.push([dist, t, p.get(t + h) - p.get(t)]);
          }
        cases.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
        changes.push(
          cases.length < 72
            ? null
            : quant(cases.slice(0, 40).reduce((sum, e) => sum + e[2], 0) / 40),
        );
      }
      last.weather = { changes, fallback, history };
    }
    return out;
  }
  return { run, parse };
}
if (typeof module !== "undefined") module.exports = engine();
else
  self.onmessage = ({ data: d }) => {
    try {
      const api = engine(),
        result = d.series ? d : api.parse(d.text, d.entity, d.unit);
      if (result.series) {
        result.rows = api.run(result.series);
        delete result.series;
      }
      self.postMessage(result);
    } catch (e) {
      self.postMessage({
        error: e instanceof SyntaxError ? "Invalid JSON file." : e.message,
      });
    }
  };
