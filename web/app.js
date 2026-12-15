"use strict";
const $ = (id) => document.getElementById(id);
const models = [
  "Persistence",
  "Damped trend",
  "Linear fit",
  "Daily cycle",
  "Analog",
];
const colors = ["#657883", "#bd5328", "#834da3", "#12816d", "#2861ae"];
const descriptions = [
  "Assumes pressure stays unchanged.",
  "Continues half of the last three-hour change.",
  "Extends a line fitted to seven hourly readings.",
  "Averages the same three-hour interval over the past 28 days.",
  "Finds 40 similar six-hour patterns and averages what happened next.",
];
const dot = (i) => `<i style="--c:${colors[i]}"></i>`;
const time = (t, full = false) =>
  new Date(t * 3600000).toLocaleString(
    "en-US",
    full
      ? {
          month: "short",
          day: "numeric",
          year: "numeric",
          hour: "numeric",
          minute: "2-digit",
        }
      : { month: "short", day: "numeric" },
  );
const fmt = (n, k = 2) => (Number.isFinite(n) ? n.toFixed(k) : "—");
const signed = (n) => (n == null ? "—" : (n > 0 ? "+" : "") + fmt(n));
const hpa = " <em>hPa</em>";
let provider = null;
let data = [],
  visible = [],
  index,
  days = 30,
  focus = null,
  source = "",
  worker,
  runId = 0,
  hover = 0,
  socket;
function demo() {
  let a = 11,
    p = 1013,
    v = 0;
  const rand = () => (a = (1664525 * a + 1013904223) >>> 0) / 4294967296 - 0.5;
  let end = Math.floor(Date.now() / 3600000) - 1;
  const series = [];
  for (let t = end - 2399; t <= end; t++) {
    const j = t - end,
      storm = Math.cos(j * 0.009) > 0;
    v = 0.88 * v - 0.016 * (p - 1013) + (storm ? 0.5 : 0.012) * rand();
    p += v;
    // A quiet interval tests whether the zero-change baseline takes the lead.
    if (j >= -465 && j <= -232)
      series.push([t, +(1012 + 0.06 * rand()).toFixed(2)]);
    else
      series.push([
        t,
        +(
          p +
          1.3 * Math.sin((j * Math.PI) / 12) +
          0.45 * Math.cos((j * Math.PI) / 6) +
          rand() * (storm ? 0.18 : 0.035)
        ).toFixed(2),
      ]);
  }
  start({ series, name: "Simulated barometer", demo: true });
}
function notify(text) {
  $("notice").hidden = !text;
  $("notice").textContent = text;
}
function fail(text) {
  if ($("modal").open) $("error").textContent = text;
  else notify(text);
  $("read").disabled = $("analyze").disabled = false;
}
function start(params) {
  worker?.terminate();
  const local = ++runId;
  $("error").textContent = "";
  notify("Replaying hourly forecasts…");
  const url = URL.createObjectURL(
    new Blob([$("worker").textContent], { type: "text/javascript" }),
  );
  worker = new Worker(url);
  URL.revokeObjectURL(url);
  worker.onerror = () =>
    fail("Worker failed. Try another browser or allow local workers.");
  worker.onmessage = ({ data: r }) => {
    if (local !== runId) return;
    worker.terminate();
    notify("");
    $("read").disabled = $("analyze").disabled = false;
    if (r.error) return fail(r.error);
    if (r.ids) {
      $("entity").replaceChildren(...r.ids.map((id) => new Option(id, id)));
      $("multiple").hidden = false;
      return fail("Choose a single pressure sensor and run again.");
    }
    data = r.rows;
    const ms = data.at(-1).t * 3600000;
    provider = r.demo
      ? {
          demo: true,
          start: ms,
          name: "Simulated forecast",
          unit: "°F",
          hours: [
            "partlycloudy",
            "partlycloudy",
            "cloudy",
            "cloudy",
            "cloudy",
            "rainy",
            "rainy",
            "cloudy",
            "partlycloudy",
            "partlycloudy",
            "sunny",
            "sunny",
          ].map((condition, i) => ({
            condition:
              new Date(ms + (i + 1) * 3600000).getHours() >= 18 ||
              new Date(ms + (i + 1) * 3600000).getHours() < 6
                ? condition === "sunny"
                  ? "clear-night"
                  : condition === "partlycloudy"
                    ? "cloudy"
                    : condition
                : condition,
            temperature: [62, 62, 61, 60, 59, 58, 58, 59, 61, 62, 63, 65][i],
            datetime: new Date(ms + (i + 1) * 3600000).toISOString(),
            precipitation_probability: [
              5, 8, 12, 20, 28, 50, 55, 32, 18, 10, 5, 4,
            ][i],
          })),
        }
      : params.feed;
    $("weather").selected = 0;
    focus = null;
    index = new Map(data.map((r) => [r.t, r]));
    source = r.name;
    $("sensor").textContent = source;
    $("badge").className = r.demo ? "" : "real";
    $("badge").textContent = r.demo ? "Demo data" : "Historical replay";
    if (!r.demo && $("modal").open) $("modal").close();
    const notes = [];
    if (r.invalid) notes.push(r.invalid + " invalid readings skipped.");
    if (r.trimmed) notes.push("Using the latest 180 days.");
    const gaps = data.at(-1).t - data[0].t + 1 - data.length;
    if (gaps) notes.push(gaps + " missing hours. No interpolation.");
    if (!data.at(-1).pred && !data.at(-1).weather.fallback)
      notes.push(
        "Model comparison needs a longer history with consecutive hourly readings.",
      );
    notify(notes.join(" "));
    if (!r.demo) switchView(false);
    render();
  };
  worker.postMessage(params);
}
function render() {
  if (!data.length) return;
  const last = data.at(-1),
    i = last.leader;
  visible = data.filter((r) => r.t > last.t - days * 24);
  $("asof").textContent = "As of " + time(last.t, true);
  if (!$("weather").hidden)
    forecastView(
      $("weather"),
      {
        weather: last.weather,
        hour: last.t,
        models,
        leader: i,
        pressure: last.v,
      },
      provider,
      $("weather").selected || 0,
    );
  const decided = visible.filter((r) => r.leader != null && index.has(r.t + 3));
  const error = (r, guess) => Math.abs(index.get(r.t + 3).v - r.v - guess);
  const base = decided.reduce((sum, r) => sum + error(r, 0), 0);
  const selected = decided.reduce((sum, r) => sum + error(r, r.forecast), 0);
  const gain = base > 0 ? 100 * (1 - selected / base) : null;
  $("basis").textContent = decided.length
    ? "vs. baseline · " + decided.length + " decisions"
    : "No verified decisions";
  const first = visible[0],
    diff = last.v - index.get(last.t - 3)?.v;
  $("period").textContent =
    `${time(first.t)} – ${time(last.t, true)} · ${visible.length.toLocaleString()} hourly readings`;
  $("latest").innerHTML = fmt(last.v, 1) + hpa;
  $("delta").textContent = Number.isFinite(diff)
    ? signed(diff) + " hPa in 3 hours"
    : "No 3h comparison";
  $("active").innerHTML = i == null ? "Warming up" : dot(i) + " " + models[i];
  $("selection").textContent = (last.n ?? 0) + " matched · 7 days";
  $("future").innerHTML = signed(last.forecast) + hpa;
  $("direction").textContent =
    last.forecast == null
      ? "Insufficient history"
      : (i == null ? "Analog · " : "") +
        (last.forecast >= 1.5
          ? "Rising"
          : last.forecast <= -1.5
            ? "Falling"
            : "Little change");
  $("skill").textContent = gain == null ? "—" : fmt(gain, 1) + "%";
  $("skill").style.color = gain > 0 ? "#058668" : gain < 0 ? "#bb4425" : "";
  const pairs = visible.filter((r) => r.pred && index.has(r.t + 3));
  const scores = models.map((_, m) =>
    pairs.length
      ? Math.round(
          (pairs.reduce(
            (sum, r) => sum + Math.abs(index.get(r.t + 3).v - r.v - r.pred[m]),
            0,
          ) /
            pairs.length) *
            1000,
        ) / 1000
      : null,
  );
  const order = models.map((_, i) => i).sort((a, b) => scores[a] - scores[b]);
  $("rows").innerHTML = order
    .map(
      (m, k) =>
        `<button class="rank ${focus != null && focus !== m ? "off" : ""}" data-i="${m}" style="--c:${colors[m]}"><small>${k + 1}</small><span>${dot(m)}${models[m]}</span><b>${fmt(scores[m], 3)}</b><progress value="${scores[m] ?? 0}" max="${Math.max(...scores, 0.001)}"></progress></button>`,
    )
    .join("");
  $("detail").textContent =
    focus == null
      ? pairs.length
        ? `${pairs.length} matched outcomes · hPa. Select a model to isolate its history.`
        : "No completed forecast pairs in view."
      : descriptions[focus] +
        " Latest 3h change: " +
        signed(last.pred?.[focus]) +
        " hPa.";
  $("legend").innerHTML = models
    .map(
      (m, k) =>
        `<button data-i="${k}" class="${focus != null && focus !== k ? "off" : ""}" aria-pressed="${focus === k}">${dot(k)}${m}</button>`,
    )
    .join("");
  document.querySelectorAll("[data-i]").forEach(
    (btn) =>
      (btn.onclick = () => {
        focus = focus === +btn.dataset.i ? null : +btn.dataset.i;
        if ($("metric").value === "v") $("metric").value = "scores";
        render();
      }),
  );
  let spans = [],
    count = 0,
    changes = 0,
    wins = [0, 0, 0, 0, 0];
  for (let t = first.t; t <= last.t; t++) {
    const m = index.get(t)?.leader,
      prev = spans.at(-1);
    if (prev && m === prev.m) prev.n++;
    else {
      if (prev?.m != null && m != null) changes++;
      spans.push({ t, m, n: 1 });
    }
    if (m != null) {
      wins[m]++;
      count++;
    }
  }
  $("rail").innerHTML = spans
    .map(
      ({ t, m, n }) =>
        `<div style="flex:${n};--c:${colors[m] || "#e6ebf2"}" title="${time(t, true)} · ${models[m] || "No selection"} · ${n}h"></div>`,
    )
    .join("");
  $("switches").textContent =
    changes + " switches · " + count + " ranked hours";
  $("from").textContent = time(first.t);
  $("until").textContent = time(last.t);
  $("shares").innerHTML =
    wins
      .map((n, m) =>
        n
          ? `<span>${dot(m)}${models[m]} ${fmt((n / count) * 100, 1)}%</span>`
          : "",
      )
      .join("") +
    (count < last.t - first.t + 1 ? "<span>Gray · unranked</span>" : "");
  chart();
}
function chart() {
  if ($("analytics").hidden) return;
  if (!visible.length) return;
  const c = $("chart"),
    w = c.clientWidth,
    h = c.clientHeight,
    mode = $("metric").value;
  $("tip").hidden = true;
  const pressure = mode === "v";
  $("legend").hidden = pressure;
  const text = {
    v: ["Observed pressure", "Hourly pressure (hPa)"],
    scores: [
      "Error over time",
      "Rolling mean absolute error (hPa) · lower is better",
    ],
    abs: ["Absolute error", "Error by forecast issue time (hPa)"],
    pred: ["Predicted change", "Three-hour forecast by issue time (hPa)"],
  };
  $("charttitle").textContent = text[mode][0];
  $("help").textContent = text[mode][1];
  const ids = pressure ? [4] : focus == null ? [0, 1, 2, 3, 4] : [focus];
  const values = (r) =>
    pressure
      ? [0, 0, 0, 0, r.v]
      : mode === "abs"
        ? r.pred?.map((v) => Math.abs(index.get(r.t + 3)?.v - r.v - v))
        : r[mode];
  const points = visible.map((r) => ({ t: r.t, y: values(r) })),
    numbers = points
      .flatMap((r) => ids.map((i) => r.y?.[i]))
      .filter(Number.isFinite);
  if (!numbers.length) {
    c.innerHTML =
      "<span>Waiting for comparable forecasts.<br>Choose Pressure to see observations.</span>";
    $("plot").onpointermove = $("plot").onkeydown = null;
    return;
  }
  const low = pressure ? Math.min(...numbers) : Math.min(0, ...numbers),
    high = Math.max(low + 0.01, ...numbers),
    step = (high - low) / 4;
  const left = pressure ? 55 : 40,
    right = w - 10,
    first = points[0].t,
    last = points.at(-1).t,
    span = last - first || 1;
  const x = (t) => left + ((t - first) / span) * (right - left),
    y = (v) => h - 30 - ((v - low) / (high - low)) * (h - 46);
  let svg = `<svg width="${w}" height="${h}" role="img" aria-label="${text[mode][0]}" font-size="11" fill="currentColor">`;
  for (let i = 0; i <= 4; i++) {
    const v = low + i * step;
    svg += `<path d="M${left} ${y(v)}H${right}" stroke="#e3e9f1" stroke-dasharray="4 4"/><text text-anchor="end" x="${left - 9}" y="${y(v) + 4}">${fmt(v, step < 0.1 ? 3 : step < 1 ? 2 : 1)}</text>`;
  }
  const ticks = Math.min(span, Math.max(1, Math.floor((right - left) / 90)));
  for (let j = 0; j <= ticks; j++) {
    const t = Math.round(first + ((last - first) * j) / ticks);
    if (j && last === first) break;
    svg += `<text x="${x(t)}" text-anchor="${!j ? "start" : j === ticks ? "end" : "middle"}" y="${h - 5}">${span < 72 ? new Date(t * 3600000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : time(t)}</text>`;
  }
  for (const i of ids) {
    let path = "",
      prev = null;
    for (const r of points) {
      if (!Number.isFinite(r.y?.[i])) continue;
      path +=
        (prev === r.t - 1 ? "L" : "M") +
        x(r.t).toFixed(2) +
        " " +
        y(r.y[i]).toFixed(2);
      prev = r.t;
    }
    svg += `<path d="${path}" stroke="${colors[i]}" stroke-linejoin="round" stroke-linecap="round" fill="none" stroke-width="${mode === "scores" || pressure ? 2 : 1.2}"/>`;
    if (prev != null)
      svg += `<circle cx="${x(prev)}" cy="${y(values(index.get(prev))[i])}" r="3" fill="${colors[i]}"/>`;
  }
  c.innerHTML = svg + '<g id="cursor"></g></svg>';
  hover = points.length - 1;
  function show(j) {
    hover = Math.max(0, Math.min(points.length - 1, j));
    const r = points[hover],
      pos = x(r.t);
    $("cursor").innerHTML =
      `<path d="M${pos} 5V${h - 30}" stroke="#697b94" stroke-dasharray="3 4"/>` +
      ids
        .filter((i) => Number.isFinite(r.y?.[i]))
        .map(
          (i) =>
            `<circle cx="${pos}" cy="${y(r.y[i])}" r="4" stroke="white" fill="${colors[i]}"/>`,
        )
        .join("");
    const tip = $("tip");
    tip.hidden = false;
    tip.innerHTML =
      time(r.t, true) +
      ids
        .map(
          (i) =>
            `<div><span>${dot(i)} ${pressure ? "Pressure" : models[i]}</span>${fmt(r.y?.[i], 3)}</div>`,
        )
        .join("");
    tip.style.left =
      Math.max(
        0,
        Math.min(
          w - tip.offsetWidth,
          pos > w / 2 ? pos - tip.offsetWidth - 12 : pos + 12,
        ),
      ) + "px";
  }
  $("plot").onpointermove = (e) => {
    const target =
      first +
      ((e.clientX - c.getBoundingClientRect().left - left) * span) /
        (right - left);
    let j = points.findIndex((p) => p.t >= target);
    if (j < 0) j = points.length - 1;
    else if (j && target - points[j - 1].t < points[j].t - target) j--;
    show(j);
  };
  $("plot").onkeydown = (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      show(hover + (e.key === "ArrowRight" ? 1 : -1));
    }
  };
  $("plot").onpointerleave = $("plot").onblur = () => {
    $("tip").hidden = true;
    if ($("cursor")) $("cursor").innerHTML = "";
  };
}
