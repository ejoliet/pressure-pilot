# Publish Pressure Pilot 0.3.0

The manifest targets `ejoliet/pressure-pilot`. Use a dedicated repository for HACS. Keep the repository root at the same level as `hacs.json` and `custom_components`. A subdirectory of a multi-project Pages repository can host the standalone page, but will not provide this HACS integration layout.

1. If changing the repository owner or name, run `python prepare_hacs.py OWNER/REPOSITORY`. For organizations append `--maintainer USERNAME`. Check the manifest, MIT license, and README. Commit this directory including `.github` and `docs/.nojekyll`. No sensor data or authentication is required.
2. Create the public repository on GitHub. Enable issues. Set a description and topics such as `home-assistant`, `hacs`, `weather` and `barometer`. Push the source to `main`. The workflow checks HACS metadata, hassfest, the model, the generated site, the browser and an isolated Home Assistant instance.
3. In GitHub Settings → Pages choose **Deploy from a branch**, branch **main**, folder **/docs**. The checked-in page is ready for this method. For a different static host, copy `docs/index.html` alone. Review [GitHub Pages configuration](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).
4. Check the GitHub Actions results, then test installing as a [HACS custom integration repository](https://www.hacs.xyz/docs/publish/integration/) on a spare Home Assistant instance. Verify the card JavaScript resource and at least one forecast after a restart. Create a stable GitHub release tagged `v0.3.0`. HACS uses the source tree. No uploaded release ZIP is required. Default-store listing is a separate submission.
5. For later releases update `manifest.json`, the card resource version in README, and the changelog. Rebuild both the page and the bundled dashboard card with `python build.py` after changing `web/`. Verify the new resource URL in Home Assistant after card changes.

## Local verification

The model tests and page builder use standard Python. The parity test also needs Node.js. These checks use synthetic data.

```sh
python build.py
python -m unittest discover -s tests -v
python tests/parity.py
node tests/imports.cjs
uv run --no-project --python 3.14 --with homeassistant==2026.12.2 python tests/smoke.py
```

For full browser verification create a local environment. The test server only binds to loopback. The end-to-end test registers a simulated hourly weather provider, creates its own temporary account, imports hourly pressure statistics in pascals and requests them in hectopascals. It needs no access to a real installation.

```sh
uv venv --python 3.14
uv pip install homeassistant==2026.12.2 playwright==1.66.0
.venv/bin/python -m playwright install chromium
.venv/bin/python tests/browser.py
PILOT_E2E=1 .venv/bin/python tests/smoke.py
```

Run `python -m http.server 8000 --bind 127.0.0.1 --directory docs` for a local browser preview. The demo is generated in the browser. Its plotted values are illustrative.

The HACS checks that depend on GitHub repository metadata and the hosted Pages origin can only be verified after publication.
