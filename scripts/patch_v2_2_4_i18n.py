#!/usr/bin/env python3
"""Fill in the missing settings.ai_translate.* keys in en.json (26 keys the
AI Translate settings tab renders — they showed as raw keys on screen). The
translator falls back to en for the other 11 locales, so this fixes every
language at once. Keeps the existing description."""
import json, pathlib

p = pathlib.Path("/home/z/my-project/liner-app/src/languages/locales/en.json")
data = json.loads(p.read_text(encoding="utf-8"))

block = data["settings"]["ai_translate"]
print("existing keys:", sorted(block.keys()))

block.update(
    {
        "title": "Translate lyrics with AI",
        "enable_label": "Show translated lyrics",
        "enable_hint": "Display AI-translated lines right under the original lyrics in the fullscreen player.",
        "auto_label": "Translate automatically",
        "auto_hint": "Translate every song's lyrics as soon as they load, without touching the AI button.",
        "provider_section": "Translation provider",
        "provider_hint": "Pick the AI service that translates your lyrics.",
        "free_badge": "Free",
        "ready_badge": "Ready",
        "key_needed_badge": "API key needed",
        "config_section": "Configuration",
        "api_key_label": "API key",
        "api_key_hint": "Kept in this browser and used only for your lyric translations.",
        "model_label": "Model",
        "model_hint": "Leave empty to use the provider default ({model}).",
        "ollama_url_label": "Ollama server URL",
        "ollama_hint": "Point this at the machine running Ollama, e.g. http://localhost:11434.",
        "test_button": "Test connection",
        "test_ok": "Connected",
        "test_fail": "Test failed",
        "test_unexpected": "The provider replied, but the sample lines did not come back translated.",
        "language_section": "Target language",
        "language_hint": "Lyrics are translated into this language.",
        "cache_section": "Translation cache",
        "cache_hint": "Translations are cached in this browser, so songs you replay show up instantly.",
        "cache_clear": "Clear cache ({count} lines)",
    }
)

p.write_text(
    json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
)
print("en.json now has", len(block), "ai_translate keys")
