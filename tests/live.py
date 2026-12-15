"""Optional browser-to-Core test. Credentials exist only in the temporary test instance."""

import os
from datetime import UTC, datetime, timedelta
from pathlib import Path

from homeassistant.auth.const import GROUP_ID_ADMIN
from homeassistant.core import SupportsResponse
from playwright.async_api import async_playwright


async def check(hass, port):
    user = await hass.auth.async_create_user(
        "Browser fixture", group_ids=[GROUP_ID_ADMIN]
    )
    session = await hass.auth.async_create_refresh_token(
        user, client_id="http://localhost/"
    )
    hass.states.async_set("weather.fixture", "cloudy", {"temperature_unit": "°C"})

    async def hourly(call):
        assert call.data["type"] == "hourly"
        return {
            "weather.fixture": {
                "forecast": [
                    {
                        "datetime": (
                            datetime.now(UTC) + timedelta(hours=1)
                        ).isoformat(),
                        "condition": "rainy",
                        "temperature": 14,
                        "precipitation_probability": 68,
                    }
                ]
            }
        }

    hass.services.async_register(
        "weather", "get_forecasts", hourly, supports_response=SupportsResponse.ONLY
    )
    origin = f"http://127.0.0.1:{port}"
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=os.getenv("CHROMIUM") or None)
        p = await b.new_page()
        resp = await p.request.get(origin + "/pressurepilot/card.js")
        assert resp.ok and "PressurePilotCard" in await resp.text()
        p.set_default_timeout(6000)
        await p.goto((Path(__file__).resolve().parents[1] / "docs/index.html").as_uri())
        await p.wait_for_selector("#weather h1")
        p.on("dialog", lambda d: d.accept())
        await p.click("#connect")
        await p.fill("#url", origin)
        await p.fill("#haentity", "sensor.desk")
        await p.fill("#weatherid", "weather.fixture")
        await p.fill("#token", hass.auth.async_create_access_token(session))
        await p.click("#read")
        try:
            await p.wait_for_selector("#modal", state="hidden")
        except Exception:
            print(await p.inner_text("#error"))
            raise
        assert await p.inner_text("#sensor") == "sensor.desk"
        assert await p.inner_text("#future") == "+0.30 hPa"
        assert "14°C" in await p.inner_text(".hourly")
        assert "68% precip." in await p.inner_text(".hourly")
        assert not await p.input_value("#token")
        print("Local browser → Core WebSocket → Recorder test passed")
        await b.close()
