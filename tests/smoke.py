"""Run against real Home Assistant with isolated storage and synthetic entities."""

import asyncio
import os
import shutil
import socket
import tempfile
from datetime import UTC, datetime, timedelta
from pathlib import Path
from unittest.mock import patch

from homeassistant import bootstrap, loader
from homeassistant.components.recorder import get_instance
from homeassistant.components.recorder.models.statistics import StatisticMeanType
from homeassistant.components.recorder.statistics import async_import_statistics
from homeassistant.core import HomeAssistant


async def run(folder):
    shutil.copytree(
        Path(__file__).resolve().parents[1] / "custom_components",
        Path(folder) / "custom_components",
    )
    hass = HomeAssistant(folder)
    loader.async_setup(hass)
    hass.config.skip_pip = True
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    try:
        assert await bootstrap.async_from_config_dict(
            {
                "sensor": {},
                "recorder": {},
                "websocket_api": {},
                "http": {"server_host": "127.0.0.1", "server_port": port},
            },
            hass,
        )
        await hass.async_start()
        hass.states.async_set("sensor.desk", "1001.7", {"unit_of_measurement": "hPa"})
        hass.states.async_set("binary_sensor.wet", "off")
        end = datetime.now(UTC).replace(minute=0, second=0, microsecond=0)
        async_import_statistics(
            hass,
            {
                "source": "recorder",
                "statistic_id": "sensor.desk",
                "mean_type": StatisticMeanType.ARITHMETIC,
                "name": None,
                "has_sum": False,
                "unit_class": "pressure",
                "unit_of_measurement": "Pa",
            },
            [
                {
                    "start": end - timedelta(hours=i),
                    "mean": 100170 - 10 * i,
                    "mean_weight": 3600,
                }
                for i in range(100, 0, -1)
            ],
        )
        await get_instance(hass).async_block_till_done()
        flow = hass.config_entries.flow
        step = await flow.async_init("pressurepilot", context={"source": "user"})
        assert step["type"] == "form", step
        result = await flow.async_configure(
            step["flow_id"], {"pressure": "sensor.desk", "rain": "binary_sensor.wet"}
        )
        assert result["type"] == "create_entry", result
        await hass.async_block_till_done()
        entry = result["result"]
        print(entry.state)
        states = [
            s
            for s in hass.states.async_all("sensor")
            if "pressure_pilot" in s.entity_id
        ]
        values = {s.entity_id: s.state for s in states}
        print(values)
        assert values["sensor.pressure_pilot_desk_training_windows"] == "92"
        assert float(values["sensor.pressure_pilot_desk_predicted_change_3h"]) == 0.3
        assert values["sensor.pressure_pilot_desk_active_model"] == "Warming up"
        assert values["sensor.pressure_pilot_desk_wet_chance_3h"] == "unknown"
        assert len(states) == 23
        if os.getenv("PILOT_E2E"):
            from live import check

            await check(hass, port)
        await hass.config_entries.async_reload(entry.entry_id)
        await hass.async_block_till_done()
        assert (
            len(
                [
                    s
                    for s in hass.states.async_all("sensor")
                    if "pressure_pilot" in s.entity_id
                ]
            )
            == 23
        )
        assert (
            hass.states.get("sensor.pressure_pilot_desk_training_windows").state == "92"
        )
        await hass.config_entries.async_remove(entry.entry_id)
        assert not (
            Path(folder) / ".storage" / f"pressurepilot.{entry.entry_id}"
        ).exists()
        step = await flow.async_init("pressurepilot", context={"source": "user"})
        bad = await flow.async_configure(
            step["flow_id"], {"pressure": "sensor.missing"}
        )
        assert bad["errors"]["pressure"] == "invalid_pressure"
        hass.states.async_set("sensor.room", "29.92", {"unit_of_measurement": "inHg"})
        second = await flow.async_configure(
            step["flow_id"], {"pressure": "sensor.room"}
        )
        await hass.async_block_till_done()
        assert (
            len(
                [
                    s
                    for s in hass.states.async_all("sensor")
                    if "pressure_pilot_room" in s.entity_id
                ]
            )
            == 18
        )
        assert (
            hass.states.get("sensor.pressure_pilot_room_pressure_outlook_3h").state
            == "collecting"
        )
        await hass.config_entries.async_remove(second["result"].entry_id)
        print("Smoke test passed")
    finally:
        await hass.async_stop(force=True)


if __name__ == "__main__":
    # Exercise an offline host without needing network interface privileges.
    with (
        tempfile.TemporaryDirectory() as folder,
        patch("ifaddr.get_adapters", return_value=[]),
    ):
        asyncio.run(run(folder))
