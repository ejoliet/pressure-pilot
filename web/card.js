// Home Assistant card with optional weather.get_forecasts access.
class PressurePilotCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this.focusModel = null;
    this.mode = "forecast";
    this.forecastRequest = 0;
  }
  setConfig(config) {
    if (config.weather && !/^weather\.[a-z0-9_]+$/.test(config.weather))
      throw new Error("Choose a weather entity such as weather.home.");
    this.config = config;
    this.feed = null;
    this.updated = null;
    this.forecastRequest++;
    this.previous = null;
    this.draw();
  }
  getCardSize() {
    return this.mode === "forecast" ? 16 : 9;
  }
  set hass(h) {
    this.hostHA = h;
    this.draw();
  }
  disconnectedCallback() {
    this.shadowRoot.querySelector(".forecast")?.watch?.disconnect();
  }
  connectedCallback() {
    this.previous = null;
    this.draw();
  }
  fetchWeather() {
    const id = this.config.weather;
    if (!id || this.mode !== "forecast" || !this.hostHA.callWS) return;
    const slot = Math.floor(Date.now() / 3600000);
    if (this.updated === slot) return;
    this.updated = slot;
    const req = ++this.forecastRequest;
    const update = (hours) => {
      if (req !== this.forecastRequest) return;
      this.feed = {
        name: this.hostHA.states[id]?.attributes.friendly_name || id,
        unit: this.hostHA.states[id]?.attributes.temperature_unit,
        hours,
      };
      this.previous = null;
      if (this.isConnected) this.draw();
    };
    this.hostHA
      .callWS({
        type: "call_service",
        domain: "weather",
        service: "get_forecasts",
        target: { entity_id: id },
        service_data: { type: "hourly" },
        return_response: true,
      })
      .then(
        (r) => update(r.response?.[id]?.forecast || []),
        () => update([]),
      );
  }
  draw() {
    if (!this.hostHA || !this.config) return;
    this.fetchWeather();
    const states = this.hostHA.states;
    const choices = this.config.entity
      ? []
      : Object.values(states).filter((s) => s.attributes.pressure_pilot);
    const s = this.config.entity
      ? states[this.config.entity]
      : choices.length === 1
        ? choices[0]
        : null;
    if (this.previous === s) return;
    this.previous = s;
    const root = this.shadowRoot,
      b = s?.attributes.pressure_pilot;
    const old = root.querySelector(".forecast");
    this.horizon = old?.selected ?? this.horizon ?? 0;
    old?.watch?.disconnect();
    if (!b) {
      root.innerHTML =
        "<ha-card style='display:block;padding:20px'>Select a Pressure Pilot Active model entity in the card configuration.</ha-card>";
      return;
    }
    if (!document.getElementById("pressure-pilot-fonts")) {
      const fonts = document.createElement("style");
      fonts.id = "pressure-pilot-fonts";
      fonts.textContent = pilotCSS.slice(pilotCSS.indexOf("@font-face"));
      document.head.append(fonts);
    }
    const common = `<style>
    *{box-sizing:border-box}
    ha-card{display:block;padding:16px;color:#163c33;background:#faf9f3;font:14px "Pilot Sans",sans-serif;border-radius:16px}
    nav{display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;gap:8px}
    nav b{font:500 19px "Pilot Serif",Georgia,serif}
    nav button{background:none;border:1px solid #80988c;border-radius:8px;color:inherit;font:600 13px "Pilot Sans",sans-serif;padding:9px 12px;cursor:pointer}
    .stamp{display:block;font-size:12px;margin:8px 0 12px;color:#455f55;overflow-wrap:anywhere}
    .forecast .skytext{box-sizing:border-box}
    </style><nav><b>Pressure Pilot</b><button id="toggle">${this.mode === "forecast" ? "Models" : "Forecast"}</button></nav>`;
    const bind = () => {
      root.getElementById("toggle").onclick = () => {
        this.mode = this.mode === "forecast" ? "models" : "forecast";
        this.previous = null;
        this.draw();
      };
    };
    if (this.mode === "forecast") {
      root.innerHTML =
        "<ha-card><style>" +
        pilotCSS +
        "</style>" +
        common +
        '<span class="stamp"></span><div class="forecast"></div></ha-card>';
      root.querySelector(".stamp").textContent =
        b.source +
        " · " +
        new Date((b.hour * 60 + b.minute) * 60000).toLocaleString();
      forecastView(root.querySelector(".forecast"), b, this.feed, this.horizon);
      bind();
      return;
    }
    const colors = ["#657883", "#bd5328", "#834da3", "#12816d", "#2861ae"];
    const val = (x) => (x == null ? "—" : x.toFixed(3));
    const order = b.models
      .map((_, i) => i)
      .sort((a, c) => b.scores[a] - b.scores[c]);
    const max = Math.max(0.1, ...b.trend.flat().filter(Number.isFinite));
    const paths = order
      .map((i) => {
        let path = "",
          start = true;
        b.trend.forEach((row, k) => {
          if (row[i] == null) {
            start = true;
            return;
          }
          path +=
            (start ? "M" : "L") +
            (k * 10 + 5) +
            " " +
            (101 - (94 * row[i]) / max);
          start = false;
        });
        return `<path d="${path}" opacity="${this.focusModel == null || this.focusModel === i ? 1 : 0.14}" stroke="${colors[i]}" fill="none" stroke-width="2.4" vector-effect="non-scaling-stroke"/>`;
      })
      .join("");
    root.innerHTML = `<ha-card><style>${pilotCSS}</style>${common}<style>
 ha-card{display:block;padding:18px;color:#183c34;font:14px "Pilot Sans",sans-serif;font-variant-numeric:tabular-nums}
 h2{font-size:20px;margin:0 0 4px}small{display:block;color:#48615a;margin:5px 0}
 button[data-id],.row{display:grid;grid-template-columns:1fr 70px 75px;gap:6px;width:100%;align-items:center;text-align:right;padding:9px 0;border:0;background:none;color:inherit;font:inherit;font-size:13px}
 button[data-id]{cursor:pointer;border-top:1px solid #cdd6ce}button:hover,button[aria-pressed=true]{background:#e4ebdf}
 span:first-child{text-align:left}i{display:inline-block;border-radius:50%;width:9px;height:9px;margin-right:7px}
 .row{font-size:11px;color:#48615a}svg{display:block;width:100%;height:118px}footer{display:flex;justify-content:space-between}
 </style><h2>Selected · <span id="current"></span></h2><small id="src"></small>
 <div class="row"><span>Model</span><span>7d MAE</span><span>Next 3h Δ</span></div>
 ${order.map((i) => `<button data-id="${i}" aria-pressed="${this.focusModel === i}"><span><i style="background:${colors[i]}"></i><span id="m${i}"></span></span><span>${val(b.scores[i])}</span><span>${val(b.predictions[i])}</span></button>`).join("")}
 <small>Mean absolute error · hPa · lower is better</small>
 <svg viewBox="0 0 300 105" preserveAspectRatio="none" role="img" aria-label="Daily snapshots of rolling error"><path d="M5 7H295 M5 54H295 M5 101H295" stroke="currentColor" opacity=".15"/>${paths}</svg>
 <div style="display:flex;gap:1px;margin-top:4px" id="history"></div>
 <footer><small>30 days · 0–${max.toFixed(2)} hPa</small><small>Latest</small></footer>
 <small>${b.matched} matched · ${b.live} live · ${b.matched - b.live} replay</small><small id="info"></small><small id="check"></small></ha-card>`;
    bind();
    for (const [j, m] of (b.daily || []).entries()) {
      const mark = document.createElement("div");
      mark.style.cssText =
        "height:9px;flex:1;background:" + (colors[m] || "#dee4eb");
      mark.title =
        new Date((b.hour - (29 - j) * 24) * 3600000).toLocaleDateString() +
        " · " +
        (b.models[m] || "Unranked");
      root.getElementById("history").append(mark);
    }
    if (b.verified)
      root.getElementById("check").textContent =
        "Last 30 days · " +
        b.verified +
        " live forecasts · issued MAE " +
        val(b.mae) +
        " vs " +
        val(b.flat_mae) +
        " hPa unchanged.";
    root.getElementById("src").textContent =
      b.source +
      " · " +
      (b.pressure ?? "—") +
      " hPa · " +
      new Date((b.hour * 60 + b.minute) * 60000).toLocaleString();
    root.getElementById("current").textContent = s.state;
    b.models.forEach((m, i) => {
      root.getElementById("m" + i).textContent =
        m + (i === b.leader ? " ✓" : "");
    });
    root.getElementById("info").textContent =
      b.leader == null
        ? "Needs a valid reading, 72 examples and 48 matched outcomes to select."
        : "Selected three-hour change: " +
          val(b.forecast) +
          " hPa. Tap a model to isolate it.";
    root.querySelectorAll("button[data-id]").forEach(
      (btn) =>
        (btn.onclick = () => {
          const i = +btn.dataset.id;
          this.focusModel = this.focusModel === i ? null : i;
          this.previous = null;
          this.draw();
        }),
    );
  }
}
if (!customElements.get("pressure-pilot")) {
  customElements.define("pressure-pilot", PressurePilotCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: "pressure-pilot",
    name: "Pressure Pilot",
    description: "Local forecast model competition",
  });
}
