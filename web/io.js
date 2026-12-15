function switchView(modelsOpen) {
  $("weather").hidden = modelsOpen;
  $("analytics").hidden = !modelsOpen;
  $("viewForecast").setAttribute("aria-pressed", String(!modelsOpen));
  $("viewModels").setAttribute("aria-pressed", String(modelsOpen));
}
$("viewForecast").onclick = () => {
  switchView(false);
  render();
};
$("viewModels").onclick = () => {
  switchView(true);
  render();
};
$("explain").onclick = () => openPanel("explanation");
function openPanel(id) {
  for (const key of ["load", "link", "guide", "explanation"])
    $(key).hidden = key !== id;
  $("error").textContent = "";
  $("modal").showModal();
}
$("methods").innerHTML = models
  .map((m, i) => `<p>${dot(i)} <b>${m}.</b> ${descriptions[i]}</p>`)
  .join("");
$("import").onclick = () => openPanel("load");
$("connect").onclick = () => openPanel("link");
$("about").onclick = () => openPanel("guide");
$("modal").querySelector("button").onclick = () => $("modal").close();
$("modal").onclose = () => {
  if ($("analyze").disabled) {
    worker?.terminate();
    $("analyze").disabled = false;
    notify("");
  }
  $("token").value = "";
  if (socket) {
    const old = socket;
    socket = null;
    old.close();
  }
  $("read").disabled = false;
};
$("drop").ondragover = (e) => e.preventDefault();
$("drop").ondrop = (e) => {
  e.preventDefault();
  $("file").files = e.dataTransfer.files;
  $("file").onchange();
};
$("file").onchange = () => {
  $("multiple").hidden = true;
  $("error").textContent = "";
};
$("analyze").onclick = async () => {
  const f = $("file").files[0];
  if (!f) return fail("Choose a CSV or JSON file.");
  if (f.size > 32 * 1024 * 1024)
    return fail("File exceeds 32 MiB. Export one sensor or a shorter period.");
  $("analyze").disabled = true;
  try {
    start({
      text: await f.text(),
      unit: $("unit").value,
      entity: $("multiple").hidden ? "" : $("entity").value,
    });
  } catch {
    fail("Cannot read that file.");
  }
};
$("read").onclick = () => {
  const id = $("haentity").value.trim();
  const wid = $("weatherid").value.trim();
  if (wid && !/^weather\.[a-z0-9_]+$/.test(wid))
    return fail("Use an entity such as weather.home or leave the field blank.");
  let addr;
  try {
    addr = new URL($("url").value.trim());
  } catch {
    return fail("Enter your full Home Assistant address, including https://.");
  }
  const loopback =
    ["localhost", "127.0.0.1"].includes(addr.hostname) &&
    addr.protocol === "http:" &&
    location.protocol !== "https:";
  if (
    addr.username ||
    addr.password ||
    addr.search ||
    addr.hash ||
    addr.pathname !== "/" ||
    (!loopback && addr.protocol !== "https:")
  )
    return fail(
      "Use the HTTPS origin only. For a local HTTP server, import a History export instead.",
    );
  if (!/^sensor\.[a-z0-9_]+$/.test(id) || !$("token").value.trim())
    return fail("Enter a sensor entity ID and access token.");
  if (
    !confirm(
      "Send your Home Assistant credential directly to " +
        addr.origin +
        " for this import?",
    )
  )
    return;
  addr.protocol = loopback ? "ws:" : "wss:";
  addr.pathname = "/api/websocket";
  let ws;
  try {
    socket = ws = new WebSocket(addr);
  } catch {
    $("token").value = "";
    return fail("Connection blocked. Use the CSV import.");
  }
  $("read").disabled = true;
  $("error").textContent = "Connecting…";
  const end = new Date(Math.floor(Date.now() / 3600000) * 3600000);
  const begin = new Date(+end - Number($("days").value) * 86400000);
  const timer = setTimeout(
    () =>
      history ? finish() : stop("Timed out. Check access or import a file."),
    30000,
  );
  const stop = (message) => {
    clearTimeout(timer);
    if (socket !== ws) return;
    socket = null;
    ws.close();
    $("token").value = "";
    $("read").disabled = false;
    if (message) fail(message);
  };
  ws.onerror = () =>
    stop(
      "Connection blocked or unreachable. Check HTTPS, your certificate and browser permissions, or use a file.",
    );
  ws.onclose = () =>
    stop("Connection closed. Check the host and account permissions.");
  let phase = 0,
    history = null,
    unit = null;
  function finish(hours) {
    if (socket !== ws) return;
    stop();
    start({
      text: JSON.stringify({ statistics: { [id]: history } }),
      entity: id,
      unit: "hPa",
      feed: wid ? { name: wid, unit, hours: hours || [] } : null,
    });
  }
  function fetchWeather() {
    phase = 4;
    ws.send(
      JSON.stringify({
        type: "call_service",
        id: 3,
        domain: "weather",
        service: "get_forecasts",
        target: { entity_id: wid },
        service_data: { type: "hourly" },
        return_response: true,
      }),
    );
  }
  ws.onmessage = (event) => {
    if (socket !== ws) return;
    try {
      const m = JSON.parse(event.data);
      if (m.type === "auth_invalid")
        return stop("Authentication failed. Check the token.");
      if (m.type === "auth_required" && phase === 0) {
        ws.send(
          JSON.stringify({
            type: "auth",
            access_token: $("token").value.trim(),
          }),
        );
        $("token").value = "";
        phase = 1;
        return;
      }
      if (m.type === "auth_ok" && phase === 1) {
        phase = 2;
        $("error").textContent = "Fetching hourly statistics…";
        ws.send(
          JSON.stringify({
            type: "call_service",
            id: 1,
            domain: "recorder",
            service: "get_statistics",
            return_response: true,
            service_data: {
              statistic_ids: [id],
              start_time: begin.toISOString(),
              end_time: end.toISOString(),
              period: "hour",
              types: ["mean"],
              units: { pressure: "hPa" },
            },
          }),
        );
        return;
      }
      if (m.type === "result" && phase === 2 && m.id === 1) {
        if (!m.success)
          return stop(
            "Recorder rejected the request. Verify administrator access and get_statistics support.",
          );
        const rows = m.result?.response?.statistics?.[id];
        if (!rows?.length)
          return stop(
            "No hourly statistics. Check the entity ID and Recorder history.",
          );
        history = rows;
        if (!wid) return finish();
        phase = 3;
        ws.send(
          JSON.stringify({
            id: 2,
            type: "subscribe_entities",
            entity_ids: [wid],
          }),
        );
        return;
      }
      if (phase === 3 && m.id === 2) {
        if (m.type === "event") {
          unit = m.event?.a?.[wid]?.a?.temperature_unit;
          fetchWeather();
        } else if (m.type === "result" && !m.success) fetchWeather();
      }
      if (phase === 4 && m.id === 3 && m.type === "result")
        finish(m.result?.response?.[wid]?.forecast);
    } catch {
      stop("Unexpected response. Try the file importer.");
    }
  };
};
$("export").onclick = () => {
  if (!visible.length) return;
  const fields = [
    "timestamp",
    "pressure_hpa",
    "actual_change_3h",
    "selected",
    "forecast",
    "matched",
    ...models.map((m) => "pred_" + m),
    ...models.map((m) => "mae7d_" + m),
  ];
  const lines = visible.map((r) =>
    [
      new Date(r.t * 3600000).toISOString(),
      r.v,
      index.has(r.t + 3) ? +(index.get(r.t + 3).v - r.v).toFixed(4) : "",
      models[r.leader] ?? (r.pred ? "Analog warmup" : ""),
      r.forecast,
      r.n,
      ...(r.pred ?? Array(5)),
      ...(r.scores ?? Array(5)),
    ].join(","),
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([[fields.join(","), ...lines].join("\r\n")], { type: "text/csv" }),
  );
  a.download =
    "pressure-pilot-" + ($("badge").className ? "replay" : "demo") + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
$("ranges").onclick = (e) => {
  if (!e.target.dataset.days) return;
  days = +e.target.dataset.days;
  document
    .querySelectorAll("[data-days]")
    .forEach((b) => b.classList.toggle("on", e.target === b));
  render();
};
$("metric").onchange = chart;
$("reset").onclick = () => {
  focus = null;
  render();
};
$("demo").onclick = demo;
new ResizeObserver(() => chart()).observe($("chart"));
demo();
