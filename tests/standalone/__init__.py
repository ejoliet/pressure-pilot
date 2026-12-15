"""Load the pure model modules independently of Home Assistant."""

from pathlib import Path

__path__ = [
    str(Path(__file__).resolve().parents[2] / "custom_components" / "pressurepilot")
]
