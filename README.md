# Pressure Pilot

Pressure Pilot gives you a three-, six- and twelve-hour weather outlook from a fixed barometer. Open **Forecast** for the outlook and **Models** to compare the five algorithms competing for the three-hour forecast. An indoor Aqara pressure sensor is enough to start.

**Pressure cues are experimental.** The local outlook describes whether conditions may settle, change little or become unsettled. Cloud cover, precipitation and outdoor temperature require other observations. For an hourly forecast, optionally connect a Home Assistant weather entity. Use official forecasts for safety decisions.

![Browser replay with simulated pressure observations](preview.png)

The screenshot uses generated demo data, including synthetic hourly weather. It makes no claim about forecast skill at a real station.

## Two ways to use it

| | Home Assistant integration | [Standalone page](docs/index.html) |
|---|---|---|
| Operation | Hourly, even with the dashboard closed | One historical replay per import |
| Data | Existing pressure entity, optional binary rain detector | Local CSV or JSON, or a snapshot from Recorder |
| Tracking | Durable hourly decisions, live scores and historical replay | In-memory comparisons and downloadable CSV |
| Display | Dashboard card, history sensors and automation entities | Interactive plots, 7/30/90-day and full-range views, leader timeline |
| Internet | No outbound calls by the integration | No network for file analysis. Direct connection to your chosen Home Assistant host for Recorder import |

## Install on Home Assistant

Use Core 2026.12 or later. The tested release is 2026.12.2. Back up your configuration first. Verify that a fixed pressure sensor reports a number and units in Developer tools → States. No new Aqara hub or custom firmware is required. Offline operation depends on the upstream sensor integration also working locally.

1. Once the repository is public, open Home Assistant Community Store (HACS) → ⋮ → Custom repositories. Add the URL of this GitHub repository as **Integration**. Find Pressure Pilot in HACS and download it.
2. Alternatively, copy the entire `custom_components/pressurepilot` folder into the Home Assistant configuration directory under `custom_components`. The resulting manifest path on Home Assistant OS is `/config/custom_components/pressurepilot/manifest.json`.
3. Restart Home Assistant. Open Settings → Devices & services → Add integration → Pressure Pilot. Choose the pressure entity. Leave rain blank unless a local binary rain detector turns on for actual wetness.
4. For an upgrade from 0.1.0 or 0.2.0, replace the component files and restart. Keep the existing entry. The first load adds competition records by replaying stored pressure history. Older issued forecasts remain unchanged. The new selection controls the next hourly forecast.

### Dashboard card

1. After the integration loads, enable Advanced Mode in your profile if needed. Open Settings → Dashboards → ⋮ → Resources. Add `/pressurepilot/card.js?v=0.3.0` as a **JavaScript module**. Reload the browser. The integration serves this file itself.
2. Edit a dashboard → Add card → Manual. With one configured barometer, paste this single line.

```yaml
type: custom:pressure-pilot
```

To show up to 24 hours of weather from an existing provider, include an optional `weather` entity. For multiple barometers also specify the actual **Active model** sensor from the Pressure Pilot device. Replace the illustrative IDs below.

```yaml
type: custom:pressure-pilot
entity: sensor.pressure_pilot_desk_active_model
weather: weather.home
```

On upgrade, edit the existing resource URL to use the new version and reload. The **Forecast** view reads the integration's stored outlook. Select a horizon to see the predicted endpoint on the barometer plot. The dashed segment connects two points and does not estimate the intermediate hours. The optional hourly strip uses [weather.get_forecasts](https://www.home-assistant.io/actions/weather.get_forecasts/) when the card is visible and Home Assistant updates. It requests hourly data at most once per hour per mounted card. Support and internet use depend on the provider.

In **Models**, the check mark identifies the model in use. Tap a model to isolate its line and tap it again to restore all lines. The chart samples the rolling errors once per day for 30 days. Each colored segment below it identifies the winner on that day. Gray means no selection. Counts separate live comparisons from simulated historical ones. The footer compares the error of all actual issued forecasts with unchanged pressure over 30 days, including warm-up forecasts.

For hourly detail use the five **MAE 7d** sensors in a built-in History Graph. New entity histories start when installed. Use **Predicted change 3h**, **Pressure outlook 3h**, **Active model** and **Live comparisons 7d** in automations. Use **Weather outlook 3h**, **Weather outlook 6h** and **Weather outlook 12h** for the local interpretation. Expect 18 sensors, or 23 with a rain detector.

## Standalone browser dashboard

Download and open `docs/index.html` in a modern browser, or serve the `docs` directory. No build, backend or external scripts are needed. A Web Worker runs the model replay off the main thread. The app opens with a clearly marked synthetic example. Importing pressure data replaces the example. The hourly provider strip only appears when configured. Select Models to see the competition. Tap any leaderboard row to isolate one model. Hover or use arrow keys on the chart. The download button exports hourly results for the displayed period.

**Import file** is the simplest and safest route. In Home Assistant History select the pressure sensor, choose several weeks, and download CSV. Select the correct units if omitted. Multi-entity files prompt for a sensor. The importer also accepts REST history arrays, Recorder statistics JSON, and comma, tab or semicolon delimited data such as the following rows.

```csv
timestamp,pressure
2026-01-10T10:00:00Z,1012.4
2026-01-10T11:00:00Z,1012.1
```

Use dates with an explicit time zone. Units can be hPa, Pa, kPa, mbar, mb, bar, mmHg or inHg. Values outside 450–1100 hPa are excluded. The importer limits files to 32 MiB, averages valid observations within UTC hours and uses the last 180 days. Raw state-change exports may be sparse. Missing hours are never filled. Recorder means may differ from raw file averages or live snapshots. The latest forecast starts at the final sample time, even for an old file.

**Connect Home Assistant** accepts the pressure entity plus an optional hourly weather entity such as `weather.home`. Select a provider supporting hourly data for temperature, conditions and precipitation chances. The browser displays a snapshot in your local time and uses the provider's temperature units. It leaves missing fields blank or marked with a dash. Reconnect for fresh data. The local outlook starts from the most recent pressure sample, which can predate the provider forecast.

The connection fetches completed hourly means using [Recorder statistics](https://www.home-assistant.io/actions/recorder.get_statistics/) through the [WebSocket API](https://developers.home-assistant.io/docs/api/websocket/). This administrator-only action needs Recorder, long-term statistics and an authorized account. Use a reviewed copy on a trusted origin. A long-lived token from your Home Assistant profile grants broad access. Never put one into a repository, URL, screenshot or shared device. Verify the destination before approving the one-time request. Revoke the token after use if unnecessary.

The page uses a direct secure WebSocket to the specified HTTPS host. It clears the token input, closes the connection after the snapshot, and writes no credentials or data to browser storage. A local file or HTTP copy can also reach localhost or 127.0.0.1 over HTTP for local testing. A remote HTTPS page cannot connect to plain HTTP. If local-network permissions, TLS, or a reverse proxy block access, import a file instead. No network exposure or permissive cross-origin configuration is needed for files.

## How to interpret the outlook

The offline forecast translates predicted pressure changes into a weather cue. The numbers below are design choices, with no verified local weather skill. The pressure competition scores only pressure. It does not validate the weather descriptions or the optional provider.

| Horizon | Method | Threshold for a change |
|---|---|---|
| 3 hours | Damped trend after four consecutive hourly readings, then the competition as it warms up | 1.5 hPa |
| 6 hours | Mean change in 40 similar periods with complete six-hour outcomes | 2.0 hPa |
| 12 hours | Same approach with complete twelve-hour outcomes | 3.0 hPa |

A rise meeting the threshold gives **Clearing possible**. A drop of that magnitude gives **Unsettled weather possible**. Smaller predicted changes give **Little change expected**. Each longer horizon needs 72 complete examples before use. Times on the pressure graph refer to the timestamp of the sample or the start of its hourly bucket. Missing readings produce gaps. The illustration is decorative. The optional local wetness model and provider precipitation percentages are independent.

## What competes

| Tie priority | Model | Three-hour pressure change estimate |
|---|---|---|
| 1 | Persistence | Zero, the baseline |
| 2 | Damped trend | Half the previous three-hour change |
| 3 | Linear fit | Three times the least-squares hourly slope over seven readings |
| 4 | Daily cycle | Mean change at this hour over up to 28 prior days, zero if unavailable |
| 5 | Analog | Average outcome of the 40 closest completed examples, using recent and previous three-hour changes and circular hour distance |

The analog distance is `(Δrecent difference)² + 0.5 × (Δprevious difference)² + 4 × sin²(π × hour gap / 24)`. It is insensitive to a fixed elevation offset. Algorithms use the same valid windows. Indoor temperature and humidity are excluded because indoor conditions can diverge from outdoor weather.

**Warm-up.** A complete example needs seven consecutive pressure readings and three subsequent hours. With uninterrupted data, 81 readings give 72 training examples. Until 48 matched outcomes are verified, the forecast uses Analog. Automatic selection can start at hour 130. The integration requests up to 60 days of completed hourly means on first setup, so selection can be immediate. Each hour it adds a snapshot and keeps a rolling 180-day history. It skips pressure last reported more than three hours ago. Gaps pause model predictions until seven consecutive recent readings are available. Removing the entry deletes its private model store.

**Scoring.** At hour t, only targets observed by t can influence selection. The smallest seven-day mean absolute error (MAE) on identical completed forecasts wins. Scores are rounded to 0.001 hPa before breaking ties. Selection is recalculated hourly. A past winner can underperform, particularly with overlapping windows and few independent weather systems. The browser leaderboard instead pools forecasts issued in the chosen display interval, so it can differ from the current seven-day winner. Error reduction is 100 × (1 − total absolute error of past selections / total persistence error) over verified selection hours in view. A negative result means persistence did better. A zero denominator or no decisions gives a dash.

**Optional wetness.** The existing detector model is separate from the five pressure models. It estimates any detected wetness over the next three hours, including ongoing rain. It needs 168 labeled windows, 48 dry windows and five distinct wet UTC dates. It uses 40 neighbors with 10 prior observations at the historical base rate. Unknown observations never count as dry. Wet and baseline Brier scores measure mean squared probability error, lower is better.

## Publish and test

See [PUBLISH.md](PUBLISH.md) for the GitHub Pages configuration, HACS checks, test commands and release procedure. Licensed under MIT.
