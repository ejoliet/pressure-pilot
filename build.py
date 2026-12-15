"""Inline shared weather view, local fonts and worker. No third party runtime."""

import base64
import json
from pathlib import Path

root = Path(__file__).resolve().parent


def read(name):
    return (root / "web" / name).read_text(encoding="utf-8")


shared = read("forecast.css")
for family, name in [("Pilot Serif", "fraunces"), ("Pilot Sans", "dm-sans")]:
    font = base64.b64encode((root / f"web/fonts/{name}.woff2").read_bytes()).decode()
    license_text = read("fonts/" + name + "-LICENSE.txt")
    shared += (
        "\n/*"
        + license_text
        + "*/\n@font-face{font-family:'"
        + family
        + "';src:url(data:font/woff2;base64,"
        + font
        + ") format('woff2');font-weight:100 900;font-display:swap}"
    )
js = read("forecast.js")
html = (
    read("page.html")
    .replace("/*CSS*/", read("style.css") + shared)
    .replace("/*ENGINE*/", read("engine.js"))
    .replace("/*APP*/", js + "\n" + read("app.js") + "\n" + read("io.js"))
)
(root / "docs").mkdir(exist_ok=True)
(root / "docs" / "index.html").write_text(html, encoding="utf-8")
(root / "docs" / ".nojekyll").touch()
card = (
    "(()=>{\nconst pilotCSS="
    + json.dumps(shared)
    + ";\n"
    + js
    + "\n"
    + read("card.js")
    + "\n})();"
)
(root / "custom_components/pressurepilot/card.js").write_text(card, encoding="utf-8")
