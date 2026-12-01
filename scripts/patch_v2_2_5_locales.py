#!/usr/bin/env python3
"""Add the v2.2.5 locale strings to liner-app en.json:
- common.web_account_warning(_suffix): the web-port signup warning
  (env_warning is retired — it only nagged about the desktop bridge)
- settings.audio_visualizer.*: Off/Bars/Wave control for the restored
  fullscreen sound-wave visualizer
- settings.discord.web.*: the gateway ("self-bot") connect card labels that
  were rendering as raw keys on Settings -> Discord RPC

Other locales fall back to English (en is the fallback locale).
"""
import json
from pathlib import Path

EN = Path("/home/z/my-project/liner-app/src/languages/locales/en.json")

data = json.loads(EN.read_text())

common = data.setdefault("common", {})
common.pop("env_warning", None)  # replaced by the signup warning
common["web_account_warning"] = "The web port can\u2019t create accounts \u2014 sign up on"
common["web_account_warning_suffix"] = " or download the Liner desktop app."

settings = data.setdefault("settings", {})
settings["audio_visualizer"] = {
    "title": "Sound visualizer",
    "description": "Live audio spectrum behind the fullscreen player \u2014 the real, post-effects output of the music, as bars or a wave.",
    "off": "Off",
    "bars": "Bars",
    "wave": "Wave",
}

discord = settings.setdefault("discord", {})
discord["web"] = {
    "section": "Connect with Discord",
    "warning": "Unofficial method \u2014 Discord may treat this connection as a self-bot and ban your account. Use at your own risk. Your token is stored locally on this device only.",
    "token_placeholder": "Paste your Discord token",
    "token_saved": "Token saved on this device",
    "connect": "Connect",
    "disconnect": "Disconnect",
    "connecting": "Connecting\u2026",
    "connected_as": "Connected as {username}",
}

EN.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")
print("en.json updated:")
print("  common.web_account_warning + suffix set, env_warning removed")
print("  settings.audio_visualizer:", len(settings["audio_visualizer"]), "keys")
print("  settings.discord.web:", len(discord["web"]), "keys")
