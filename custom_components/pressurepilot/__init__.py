"""Pressure Pilot."""

from pathlib import Path

from homeassistant.components.http import StaticPathConfig
from homeassistant.const import Platform
from homeassistant.helpers.storage import Store

DOMAIN = "pressurepilot"


def storage(hass, entry):
    return Store(hass, 1, f"{DOMAIN}.{entry.entry_id}")


async def async_setup(hass, config):
    await hass.http.async_register_static_paths(
        [
            StaticPathConfig(
                "/pressurepilot/card.js",
                str(Path(__file__).with_name("card.js")),
                False,
            )
        ]
    )
    return True


async def async_setup_entry(hass, entry):
    await hass.config_entries.async_forward_entry_setups(entry, (Platform.SENSOR,))


async def async_unload_entry(hass, entry):
    await hass.config_entries.async_unload_platforms_or_raise(entry, (Platform.SENSOR,))


async def async_remove_entry(hass, entry):
    await storage(hass, entry).async_remove()
