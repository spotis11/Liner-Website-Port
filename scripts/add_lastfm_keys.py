#!/usr/bin/env python3
"""Add the Last.fm settings translation keys to liner-app en.json.

The translator falls back to English for missing keys in other locales (same
strategy the Discord web-connect keys use), so en.json is the only file that
needs the new block.
"""
import json
from collections import OrderedDict

PATH = "/home/z/my-project/liner-app/src/languages/locales/en.json"

with open(PATH, encoding="utf-8") as f:
    data = json.load(f, object_pairs_hook=OrderedDict)

settings = data["settings"]
tabs = settings["tabs"]
tabs["lastfm"] = "Last.fm"

settings["lastfm"] = OrderedDict(
    [
        (
            "description",
            "Scrobble the tracks you play to Last.fm — your listening history updates automatically.",
        ),
        ("section_connect", "Connect Last.fm"),
        ("section_scrobbling", "Scrobbling"),
        (
            "step_create",
            "Create a free API account at last.fm/api/account/create, then paste the API key and shared secret here. Everything is stored on this device and signs scrobbles locally.",
        ),
        ("create_account", "Create an API account"),
        ("api_key_placeholder", "Paste your Last.fm API key"),
        ("api_secret_placeholder", "Paste the shared secret"),
        ("connect", "Connect"),
        ("disconnect", "Disconnect"),
        (
            "connected_as",
            "Connected as {username} — scrobbling from this device only.",
        ),
        (
            "not_connected",
            "Not connected. Credentials and the session are stored on this device only.",
        ),
        (
            "error_credentials",
            "Enter both an API key and a shared secret before connecting.",
        ),
        (
            "enable",
            OrderedDict(
                [
                    ("title", "Scrobble tracks"),
                    (
                        "description",
                        "Send played tracks to your Last.fm library once they pass the halfway point.",
                    ),
                ]
            ),
        ),
        (
            "now_playing",
            OrderedDict(
                [
                    ("title", "Update now playing"),
                    (
                        "description",
                        "Show the current track in your Last.fm profile while it plays.",
                    ),
                ]
            ),
        ),
    ]
)

with open(PATH, "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=2)
    f.write("\n")

print("en.json updated: settings.tabs.lastfm + settings.lastfm.* added")
print("lastfm keys:", len(settings["lastfm"]), "| tabs.lastfm =", tabs["lastfm"])
