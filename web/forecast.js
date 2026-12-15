// Shared by the standalone page and the Home Assistant card.
const escapePilot = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
function skyArt(kind) {
  const wet = kind === "wet";
  const tone = wet
    ? ["#c0d0d0", "#99b0b5", "#77989d", "#456a75", "#244553", "#16343e"]
    : ["#f3c798", "#c3c8ab", "#96b4a4", "#608e80", "#32655b", "#153e37"];
  let seed = 129;
  const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const ridge = (points, c, wood) => {
    let d = "",
      trees = "";
    for (let i = 1; i < points.length; i++) {
      const [a, b] = points[i - 1],
        [x, y] = points[i];
      for (let u = a; u < x; u += 2) {
        const z = b + ((y - b) * (u - a)) / (x - a) + rand() * 2.5;
        d += (d ? "L" : "M") + u + " " + z.toFixed(1);
        if (wood && rand() > 0.35) {
          const h = (0.18 + rand() ** 3) * wood * (0.4 + (0.6 * u) / 800);
          trees += `M${u} ${z - h}l${-h * 0.125} ${h * 0.52}h${h * 0.05}l${-h * 0.155} ${h * 0.53}h${h * 0.46}l${-h * 0.155} ${-h * 0.53}h${h * 0.05}Z`;
        }
      }
    }
    return `<path fill="${tone[c]}" d="${d}V360H0Z"/><path fill="${tone[c]}" d="${trees}"/>`;
  };
  return `<svg class="scape" viewBox="0 0 800 360" preserveAspectRatio="none" aria-hidden="true">
 <circle cx="552" cy="143" r="73" fill="${wet ? "#dbe3df" : "#ed8044"}"/>
 <g fill="#fff9eb" opacity=".82"><path d="M157 122h330q-28-9-81-9-17-16-63-9-24-33-79-6-38-1-51 16zM438 162h339q-38-10-73-8-20-26-56-17-37-26-81 9-65-2-129 16Z"/><path d="M570 70h240V43l-42 2q-46-29-87 9-53-4-70 12Z"/></g>
 ${ridge(
   [
     [0, 262],
     [232, 211],
     [313, 173],
     [345, 178],
     [373, 170],
     [420, 184],
     [464, 177],
     [508, 188],
     [569, 159],
     [605, 176],
     [684, 145],
     [703, 156],
     [800, 130],
   ],
   0,
   0,
 )}
 ${ridge(
   [
     [0, 256],
     [270, 189],
     [345, 204],
     [448, 221],
     [520, 197],
     [575, 206],
     [648, 183],
     [682, 186],
     [715, 160],
     [756, 166],
     [801, 143],
   ],
   1,
   0,
 )}
 ${ridge(
   [
     [0, 293],
     [184, 243],
     [285, 235],
     [373, 222],
     [457, 244],
     [532, 229],
     [598, 222],
     [648, 202],
     [705, 197],
     [800, 153],
   ],
   2,
   5,
 )}
 ${ridge(
   [
     [0, 320],
     [143, 270],
     [246, 246],
     [341, 261],
     [392, 250],
     [498, 238],
     [575, 255],
     [710, 210],
     [801, 193],
   ],
   3,
   10,
 )}
 ${ridge(
   [
     [0, 360],
     [213, 301],
     [343, 301],
     [482, 282],
     [553, 291],
     [685, 246],
     [801, 212],
   ],
   4,
   19,
 )}
 ${ridge(
   [
     [110, 360],
     [349, 324],
     [510, 334],
     [670, 299],
     [740, 282],
     [801, 263],
   ],
   5,
   54,
 )}
 <path d="M345 78q7-1 12 6 4-8 12-9M378 62q5 0 9 4 3-5 8-6M391 92q5 0 8 4 3-5 8-6" stroke="#24483f" fill="none" stroke-width="2"/>
 </svg>`;
}
const conditions = {
  sunny: "Sunny",
  "clear-night": "Clear",
  partlycloudy: "Partly cloudy",
  cloudy: "Cloudy",
  rainy: "Rain",
  pouring: "Heavy rain",
  fog: "Fog",
  snowy: "Snow",
  "snowy-rainy": "Sleet",
  hail: "Hail",
  lightning: "Thunder",
  "lightning-rainy": "Thunderstorms",
  windy: "Windy",
  "windy-variant": "Windy",
  exceptional: "Exceptional",
};
function symbol(type) {
  const night = type === "clear-night",
    sun = type === "sunny" || type === "partlycloudy";
  return `<svg viewBox="0 0 48 40" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
 ${night ? '<path fill="#f9c36d" d="M32 30A15 15 0 0 1 20 4a16 16 0 0 0 12 26Z"/>' : ""}
 ${sun ? '<g transform="translate(' + (type === "sunny" ? "24 20" : "17 15") + ')"><circle r="8" fill="#f6aa55"/><path d="M0-15v3M0 15v-3M15 0h-3M-15 0h3M-11-11l3 3M11 11l-3-3M-11 11l3-3M11-11l-3 3"/></g>' : ""}
 ${type === "sunny" || night ? "" : type.startsWith("windy") ? '<path d="M6 18h28a5 5 0 1 0-5-5M2 24h25a5 5 0 1 1-5 5M8 12h9"/>' : '<path d="M13 28a7 7 0 1 1 3-13 11 11 0 0 1 21 2 6 6 0 0 1-1 11z" fill="#fdfbf1"/>'}
 ${/rain|pour|hail|snow/.test(type) ? '<path d="M16 32l-2 4M24 32l-2 4M32 32l-2 4" stroke="#287298"/>' : type === "fog" ? '<path d="M6 33h32M14 37h26"/>' : type === "lightning" ? '<path d="M26 22l-6 9h5l-2 6 7-9h-6Z" fill="#efab54"/>' : ""}</svg>`;
}
const localClock = (ms) =>
  new Date(ms).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
const hDelta = (v) =>
  Number.isFinite(v) ? (v > 0 ? "+" : "") + v.toFixed(1) + " hPa" : "—";
function hoursHTML(feed) {
  if (!feed) return "";
  const hours =
    (Array.isArray(feed.hours) ? feed.hours : [])
      .filter(
        (h) =>
          Date.parse(h?.datetime) >=
          (feed.demo ? feed.start : Math.floor(Date.now() / 3600000) * 3600000),
      )
      .slice(0, 24) || [];
  if (!hours.length)
    return '<p class="warning">Hourly forecast unavailable. Check that the selected weather entity supports hourly forecasts.</p>';
  return `<div class="hours-head"><h2>Hourly weather</h2><small>${escapePilot(feed.name)}</small></div><div class="hourly" tabindex="0" aria-label="Hourly weather, scroll horizontally">${hours
    .map((h) => {
      const temp =
        Number.isFinite(h.temperature) && ["°C", "°F", "K"].includes(feed.unit)
          ? Math.round(h.temperature) + feed.unit
          : "—";
      const condition = Object.hasOwn(conditions, h.condition)
        ? h.condition
        : "unknown";
      const chance = h.precipitation_probability;
      return `<div><time>${localClock(Date.parse(h.datetime))}</time>${symbol(condition)}<b>${temp}</b><span>${conditions[condition] || "Unknown"}</span><small>${Number.isFinite(chance) && chance >= 0 && chance <= 100 ? chance + "% precip." : "—"}</small></div>`;
    })
    .join("")}</div>`;
}
function localLabel(v, i) {
  const threshold = [1.5, 2, 3][i];
  return !Number.isFinite(v)
    ? "Collecting readings"
    : v <= -threshold
      ? "Unsettled weather possible"
      : v >= threshold
        ? "Clearing possible"
        : "Little change expected";
}
function forecastView(el, b, feed, selected = 0) {
  const previousScroll = el.querySelector(".hourly")?.scrollLeft || 0;
  const w = b.weather;
  if (!w) {
    el.textContent = "Waiting for a pressure reading.";
    return;
  }
  const time = (b.hour * 60 + (b.minute || 0)) * 60000;
  const change = w.changes[selected],
    h = [3, 6, 12][selected];
  const title = localLabel(change, selected);
  const kind = title.startsWith("Unsettled") ? "wet" : "fair";
  const copy =
    change == null
      ? selected
        ? "Longer outlooks need more complete hourly readings."
        : "Four consecutive hourly readings start a provisional outlook."
      : kind === "wet"
        ? "Falling pressure suggests more cloud cover or showers could develop."
        : title.startsWith("Clearing")
          ? "Rising pressure suggests the weather may become more settled."
          : "Pressure looks fairly steady. Current conditions may continue.";
  const model = selected
    ? "Analog"
    : w.fallback
      ? "Damped trend · provisional"
      : b.leader == null
        ? "Analog · warm-up"
        : b.models[b.leader];
  const localRows = feed?.hours?.length
    ? ""
    : `<div class="hours-head"><h2>Local outlook</h2><small>From pressure changes</small></div><div class="periods">${[3, 6, 12].map((n, j) => `<button data-horizon="${j}"><time>${localClock(time + n * 3600000)}</time><b>${localLabel(w.changes[j], j)}</b><span>${hDelta(w.changes[j])}</span></button>`).join("")}</div>`;
  const wet =
    Number.isFinite(b.wet_chance) && !selected
      ? `<p class="wet">${b.wet_chance.toFixed(0)}% chance of a wet detector in 3 hours</p>`
      : "";
  el.innerHTML = `<section class="sky ${kind}">${skyArt(kind)}<div class="skytext">
 <h1>${title}</h1><p>${copy}</p>
 <div class="horizons" aria-label="Forecast horizon">${[3, 6, 12].map((n, j) => `<button data-horizon="${j}" aria-pressed="${j === selected}">${n} hours</button>`).join("")}</div>
 <small>${change == null ? "Waiting for data" : escapePilot(model) + " · " + hDelta(change) + " by " + localClock(time + h * 3600000)}</small>${wet}</div></section>
 ${hoursHTML(feed)}${localRows}
 <div class="pressure-head"><h2>Barometer</h2><strong>${Number.isFinite(b.pressure) ? b.pressure.toFixed(1) + " hPa" : "—"}</strong></div>
 <div class="profile"></div>
 <div class="profile-key"><span>Observed</span><span>Forecast</span><small>${b.weather.fallback ? "Provisional · " : ""}Pressure only</small></div>`;
  if (el.querySelector(".hourly"))
    el.querySelector(".hourly").scrollLeft = previousScroll;
  const plot = el.querySelector(".profile");
  function graph() {
    const W = Math.max(200, plot.clientWidth),
      H = 162,
      N = W < 480 ? 12 : 24;
    const pts = w.history.slice(-N - 1),
      target =
        change == null || !Number.isFinite(b.pressure)
          ? null
          : b.pressure + change;
    const values = [...pts, target].filter(Number.isFinite);
    if (!values.length) {
      plot.textContent = "No recent readings";
      return;
    }
    const lo = Math.floor(Math.min(...values) * 2) / 2 - 0.25,
      hi = Math.ceil(Math.max(...values) * 2) / 2 + 0.25;
    const x = (k) => 44 + ((k + N) * (W - 79)) / (N + h),
      y = (v) => 12 + ((hi - v) * 115) / (hi - lo);
    let line = "",
      last = false;
    pts.forEach((v, i) => {
      if (Number.isFinite(v))
        line += (last ? "L" : "M") + x(i - N) + " " + y(v);
      last = Number.isFinite(v);
    });
    const hours = W < 320 ? [-N, 0, h] : [-N, -N * 0.5, 0, h];
    plot.innerHTML = `<svg width="100%" height="${H}" role="img" aria-label="Pressure history and projected change of ${hDelta(change)} in ${h} hours"><rect x="${x(0)}" y="3" width="${W - x(0)}" height="131" fill="#ed8b4f" opacity=".09"/>
 ${[lo, (hi + lo) / 2, hi].map((v) => `<path d="M44 ${y(v)}H${W}" stroke="currentColor" opacity=".17" stroke-dasharray="3 4"/><text x="39" text-anchor="end" y="${y(v) + 4}">${v.toFixed(1)}</text>`).join("")}
 <path d="${line}" fill="none" stroke="#197565" stroke-width="2.6" stroke-linejoin="round"/>
 ${pts.map((v, i) => (Number.isFinite(v) ? `<circle cx="${x(i - N)}" cy="${y(v)}" r="${i === N ? 4.5 : 1.9}" fill="#197565"/>` : "")).join("")}
 ${target == null ? "" : `<path d="M${x(0)} ${y(b.pressure)}L${x(h)} ${y(target)}" stroke="#bb562a" stroke-dasharray="5 4" stroke-width="2.5"/><circle cx="${x(h)}" cy="${y(target)}" r="4.5" fill="#bb562a"/>`}
 ${hours.map((k, i) => `<text text-anchor="middle" x="${x(k) + (k === h ? 9 : k === 0 ? -7 : 0)}" y="154">${k === 0 ? "Latest" : k === h ? "+" + k + "h" : new Date(time + k * 3600000).toLocaleTimeString("en-US", { hour: "numeric" })}</text>`).join("")}</svg>`;
  }
  el.watch?.disconnect();
  el.watch = new ResizeObserver(graph);
  el.watch.observe(plot);
  graph();
  el.querySelectorAll("[data-horizon]").forEach(
    (btn) =>
      (btn.onclick = () => {
        const j = +btn.dataset.horizon;
        el.selected = j;
        forecastView(el, b, feed, j);
        el.querySelector('.horizons [data-horizon="' + j + '"]').focus({
          preventScroll: true,
        });
      }),
  );
}
