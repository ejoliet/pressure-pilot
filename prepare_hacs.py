"""Complete project metadata for an owner-selected repository. No network calls."""

import argparse
import json
import re
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("repository", help="GitHub owner/repository")
parser.add_argument("--maintainer", help="GitHub username, defaults to owner")
args = parser.parse_args()
if not re.fullmatch(r"[a-zA-Z0-9-]+/[a-zA-Z0-9_.-]+", args.repository):
    parser.error("Expected owner/repository")
owner = args.maintainer or args.repository.split("/")[0]
if not re.fullmatch("[a-zA-Z0-9-]+", owner):
    parser.error("Use a GitHub username without the @")
root = Path(__file__).resolve().parent
path = root / "custom_components/pressurepilot/manifest.json"
manifest = json.loads(path.read_text())
url = "https://github.com/" + args.repository
manifest.update(
    codeowners=["@" + owner],
    documentation=url + "#readme",
    issue_tracker=url + "/issues",
)
path.write_text(json.dumps(manifest, indent=2) + "\n")
print("Updated local metadata. No files published.")
