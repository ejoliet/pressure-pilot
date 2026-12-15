"""Hourly local snapshots, optional observed wetness and live verification."""

import logging
from datetime import datetime, timedelta

from homeassistant.components.sensor import SensorEntity
from homeassistant.core import callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.event import (
    async_track_state_change_event,
    async_track_utc_time_change,
)
from homeassistant.util import dt as dt_util

from . import DOMAIN, storage
from .competition import NAMES, replay
from .model import pressure, record, summarize

_LOGGER = logging.getLogger(__name__)
SENSORS = {
    **{
        f"weather_{hours}": (
            f"Weather outlook {hours}h",
            None,
            "mdi:weather-partly-cloudy",
        )
        for hours in (3, 6, 12)
    },
    "leader": ("Active model", None, "mdi:trophy-outline"),
    "matched": ("Matched forecasts 7d", None, "mdi:counter"),
    "live_count": ("Live comparisons 7d", None, "mdi:access-point"),
    **{
        f"error_{i}": (f"{name} MAE 7d", "hPa", "mdi:chart-line")
        for i, name in enumerate(NAMES)
    },
    "outlook": ("Pressure outlook 3h", None, "mdi:weather-cloudy-arrow-right"),
    "change": ("Observed change 3h", "hPa", "mdi:chart-line"),
    "forecast": ("Predicted change 3h", "hPa", "mdi:chart-timeline-variant"),
    "cases": ("Training windows", None, "mdi:database"),
    "mae": ("Mean absolute error", "hPa", "mdi:target"),
    "flat_mae": ("Unchanged pressure error", "hPa", "mdi:target"),
    "verified": ("Verified forecasts", None, "mdi:check-all"),
}
RAIN = {
    "rain": ("Wet chance 3h", "%", "mdi:weather-rainy"),
    "wet_days": ("Observed wet dates", None, "mdi:calendar"),
    "brier": ("Wet Brier score", None, "mdi:target"),
    "base_brier": ("Base rate Brier score", None, "mdi:target"),
    "rain_verified": ("Verified wetness forecasts", None, "mdi:check-all"),
}


async def seed(hass, source, now):
    """Use completed hourly means if Recorder exposes them. Never fabricate rain."""
    if not hass.services.has_service("recorder", "get_statistics"):
        return {}
    end = now.replace(minute=0, second=0, microsecond=0)
    try:
        response = await hass.services.async_call(
            "recorder",
            "get_statistics",
            {
                "statistic_ids": [source],
                "period": "hour",
                "types": ["mean"],
                "start_time": end - timedelta(days=60),
                "end_time": end,
                "units": {"pressure": "hPa"},
            },
            blocking=True,
            return_response=True,
        )
        rows = {}
        for item in response["statistics"].get(source, []):
            t = int(datetime.fromisoformat(item["start"]).timestamp() // 3600)
            if (value := pressure(item.get("mean"), "hPa")) is not None:
                rows[t] = {"p": value, "wet": None}
        return rows
    except (HomeAssistantError, ValueError, KeyError, TypeError, TimeoutError) as exc:
        _LOGGER.warning(
            "Recorder seed unavailable for %s, starting live: %s", source, exc
        )
        return {}


class PilotSensor(SensorEntity):
    _attr_should_poll = False
    _attr_has_entity_name = True

    def __init__(self, entry, key, spec):
        self.key = key
        self._attr_name, self._attr_native_unit_of_measurement, self._attr_icon = spec
        self._attr_unique_id = f"{entry.entry_id}_{key}"
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, entry.entry_id)}, name=f"Pressure Pilot {entry.title}"
        )

    @callback
    def publish(self, data):
        self._attr_native_value = data.get(self.key)
        if self.key == "leader":
            self._attr_extra_state_attributes = {"pressure_pilot": data["board"]}
        if self.key == "rain":
            self._attr_extra_state_attributes = {
                "labeled_windows": data.get("rain_cases")
            }
        if self.hass is not None and self.entity_id is not None:
            self.async_write_ha_state()


async def async_setup_entry(hass, entry, async_add_entities):
    source = entry.data["pressure"]
    rain = entry.data.get("rain")
    store = storage(hass, entry)
    saved = await store.async_load()
    now = dt_util.utcnow()
    rows = (
        {int(k): v for k, v in saved["rows"].items()}
        if saved
        else await seed(hass, source, now)
    )
    upgrade = not saved or saved.get("competition") != 1
    if upgrade:
        await hass.async_add_executor_job(replay, rows)
    minute = saved["minute"] if saved else now.minute
    specs = SENSORS | (RAIN if rain else {})
    sensors = [PilotSensor(entry, k, v) for k, v in specs.items()]

    def rain_state():
        state = hass.states.get(rain) if rain else None
        return state.state if state else None

    seen = False
    gap = True
    previous = None

    @callback
    def changed(event):
        nonlocal seen, gap
        state = event.data["new_state"]
        if state is None or state.state not in ("on", "off"):
            gap = True
        elif state.state == "on":
            seen = True

    if rain:
        entry.async_on_unload(async_track_state_change_event(hass, [rain], changed))

    async def publish(result, save):
        result["board"].update(
            source=source,
            minute=minute,
            forecast=result.get("forecast"),
            mae=result.get("mae"),
            flat_mae=result.get("flat_mae"),
            verified=result.get("verified"),
        )
        for sensor in sensors:
            sensor.publish(result)
        if not save:
            return
        await store.async_save(
            {
                "minute": minute,
                "competition": 1,
                "rows": {str(k): v for k, v in rows.items()},
            }
        )

    async def tick(at):
        nonlocal seen, gap, previous
        hour = int(at.timestamp() // 3600)
        state = hass.states.get(source)
        value = None
        if state and at - state.last_reported <= timedelta(hours=3):
            value = pressure(state.state, state.attributes.get("unit_of_measurement"))
        current = rain_state()
        complete = (
            previous is not None and abs((at - previous).total_seconds() - 3600) < 90
        )
        observed = None
        if rain and complete and not gap and current in ("on", "off"):
            observed = seen or current == "on"
        seen, gap, previous = current == "on", current not in ("on", "off"), at
        result = await hass.async_add_executor_job(record, rows, hour, value, observed)
        await publish(result, True)

    if not saved:
        await tick(now)
    else:
        # On restart, keep the original issue time and skip the interrupted rain interval.
        slot = int(now.timestamp() // 3600) - (now.minute < minute)
        result = await hass.async_add_executor_job(summarize, rows, slot)
        await publish(result, upgrade)
        previous = now
        gap = True
    async_add_entities(sensors)
    entry.async_on_unload(
        async_track_utc_time_change(hass, tick, minute=minute, second=0)
    )
