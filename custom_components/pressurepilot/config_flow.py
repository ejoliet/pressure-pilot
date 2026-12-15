"""Map existing entities without requiring the Aqara hub or a specific radio."""

import probatio as vol
from homeassistant.config_entries import ConfigFlow
from homeassistant.helpers.selector import EntitySelector, EntitySelectorConfig

from . import DOMAIN
from .model import pressure

SCHEMA = vol.Schema(
    {
        vol.Required("pressure"): EntitySelector(EntitySelectorConfig(domain="sensor")),
        vol.Optional("rain"): EntitySelector(
            EntitySelectorConfig(domain="binary_sensor")
        ),
    }
)


class PilotFlow(ConfigFlow, domain=DOMAIN):
    VERSION = 1

    async def async_step_user(self, user_input=None):
        errors = {}
        if user_input is not None:
            source = user_input["pressure"]
            state = self.hass.states.get(source)
            if (
                state is None
                or pressure(state.state, state.attributes.get("unit_of_measurement"))
                is None
            ):
                errors["pressure"] = "invalid_pressure"
            else:
                await self.async_set_unique_id(source)
                self._abort_if_unique_id_configured()
                return self.async_create_entry(title=state.name, data=user_input)
        return self.async_show_form(step_id="user", data_schema=SCHEMA, errors=errors)
