#!/usr/bin/env python3
"""Add the lyrics-sync i18n keys under player.* in every locale file.

Surgical: loads each JSON, inserts the keys in a stable position (right after
report_lyrics when present, else after lyrics), and writes back with the same
2-space indent and non-ascii as-is (the files already store unicode literally).
Locale key parity is preserved across all 11 files.
"""
import json
from pathlib import Path

LOCALES = Path("/home/z/my-project/liner-app/src/languages/locales")

TRANSLATIONS = {
    "en": {
        "sync_lyrics": "Sync lyrics",
        "sync_lyrics_working": "Syncing lyrics via Evi…",
        "sync_lyrics_queued": "Queued — syncing via Evi…",
        "sync_lyrics_done": "Lyrics synced",
        "sync_lyrics_failed": "Couldn't sync the lyrics",
        "sync_lyrics_none": "No synced lyrics found",
        "sync_lyrics_unavailable": "Evi account not connected",
    },
    "es": {
        "sync_lyrics": "Sincronizar letra",
        "sync_lyrics_working": "Sincronizando letra con Evi…",
        "sync_lyrics_queued": "En cola — sincronizando con Evi…",
        "sync_lyrics_done": "Letra sincronizada",
        "sync_lyrics_failed": "No se pudo sincronizar la letra",
        "sync_lyrics_none": "No se encontró letra sincronizada",
        "sync_lyrics_unavailable": "Cuenta de Evi no conectada",
    },
    "fr": {
        "sync_lyrics": "Synchroniser les paroles",
        "sync_lyrics_working": "Synchronisation des paroles via Evi…",
        "sync_lyrics_queued": "En attente — synchronisation via Evi…",
        "sync_lyrics_done": "Paroles synchronisées",
        "sync_lyrics_failed": "Impossible de synchroniser les paroles",
        "sync_lyrics_none": "Aucune parole synchronisée trouvée",
        "sync_lyrics_unavailable": "Compte Evi non connecté",
    },
    "de": {
        "sync_lyrics": "Songtext synchronisieren",
        "sync_lyrics_working": "Songtext wird über Evi synchronisiert…",
        "sync_lyrics_queued": "In Warteschlange — Synchronisierung über Evi…",
        "sync_lyrics_done": "Songtext synchronisiert",
        "sync_lyrics_failed": "Songtext konnte nicht synchronisiert werden",
        "sync_lyrics_none": "Keine synchronisierten Songtexte gefunden",
        "sync_lyrics_unavailable": "Evi-Konto nicht verbunden",
    },
    "id": {
        "sync_lyrics": "Sinkronkan lirik",
        "sync_lyrics_working": "Menyinkronkan lirik via Evi…",
        "sync_lyrics_queued": "Masuk antrean — menyinkronkan via Evi…",
        "sync_lyrics_done": "Lirik tersinkron",
        "sync_lyrics_failed": "Gagal menyinkronkan lirik",
        "sync_lyrics_none": "Lirik sinkron tidak ditemukan",
        "sync_lyrics_unavailable": "Akun Evi tidak terhubung",
    },
    "it": {
        "sync_lyrics": "Sincronizza testo",
        "sync_lyrics_working": "Sincronizzazione testo tramite Evi…",
        "sync_lyrics_queued": "In coda — sincronizzazione tramite Evi…",
        "sync_lyrics_done": "Testo sincronizzato",
        "sync_lyrics_failed": "Impossibile sincronizzare il testo",
        "sync_lyrics_none": "Nessun testo sincronizzato trovato",
        "sync_lyrics_unavailable": "Account Evi non collegato",
    },
    "pl": {
        "sync_lyrics": "Synchronizuj tekst",
        "sync_lyrics_working": "Synchronizowanie tekstu przez Evi…",
        "sync_lyrics_queued": "W kolejce — synchronizacja przez Evi…",
        "sync_lyrics_done": "Tekst zsynchronizowany",
        "sync_lyrics_failed": "Nie udało się zsynchronizować tekstu",
        "sync_lyrics_none": "Nie znaleziono zsynchronizowanego tekstu",
        "sync_lyrics_unavailable": "Konto Evi nie połączone",
    },
    "pt": {
        "sync_lyrics": "Sincronizar letra",
        "sync_lyrics_working": "Sincronizando letra via Evi…",
        "sync_lyrics_queued": "Na fila — sincronizando via Evi…",
        "sync_lyrics_done": "Letra sincronizada",
        "sync_lyrics_failed": "Não foi possível sincronizar a letra",
        "sync_lyrics_none": "Nenhuma letra sincronizada encontrada",
        "sync_lyrics_unavailable": "Conta Evi não conectada",
    },
    "ru": {
        "sync_lyrics": "Синхронизировать текст",
        "sync_lyrics_working": "Синхронизация текста через Evi…",
        "sync_lyrics_queued": "В очереди — синхронизация через Evi…",
        "sync_lyrics_done": "Текст синхронизирован",
        "sync_lyrics_failed": "Не удалось синхронизировать текст",
        "sync_lyrics_none": "Синхронизированный текст не найден",
        "sync_lyrics_unavailable": "Аккаунт Evi не подключён",
    },
    "tr": {
        "sync_lyrics": "Şarkı sözlerini eşitle",
        "sync_lyrics_working": "Şarkı sözleri Evi ile eşitleniyor…",
        "sync_lyrics_queued": "Sırada — Evi ile eşitleniyor…",
        "sync_lyrics_done": "Şarkı sözleri eşitlendi",
        "sync_lyrics_failed": "Şarkı sözleri eşitlenemedi",
        "sync_lyrics_none": "Eşitlenmiş şarkı sözü bulunamadı",
        "sync_lyrics_unavailable": "Evi hesabı bağlı değil",
    },
    "uk": {
        "sync_lyrics": "Синхронізувати текст",
        "sync_lyrics_working": "Синхронізація тексту через Evi…",
        "sync_lyrics_queued": "У черзі — синхронізація через Evi…",
        "sync_lyrics_done": "Текст синхронізовано",
        "sync_lyrics_failed": "Не вдалося синхронізувати текст",
        "sync_lyrics_none": "Синхронізований текст не знайдено",
        "sync_lyrics_unavailable": "Акаунт Evi не підключено",
    },
}


def main() -> int:
    keys = list(TRANSLATIONS["en"].keys())
    for locale_file in sorted(LOCALES.glob("*.json")):
        code = locale_file.stem
        strings = TRANSLATIONS.get(code)
        if not strings:
            print(f"{locale_file.name}: no translation table — SKIPPED")
            continue
        data = json.loads(locale_file.read_text())
        player = data.setdefault("player", {})
        missing = [k for k in keys if k not in player]
        if not missing:
            print(f"{locale_file.name}: already complete")
            continue
        # insert right after report_lyrics (or lyrics) to keep related keys together
        rebuilt: dict = {}
        inserted = False
        for key, value in player.items():
            rebuilt[key] = value
            if not inserted and key in ("report_lyrics", "lyrics"):
                for k in keys:
                    rebuilt.setdefault(k, strings[k])
                inserted = True
        if not inserted:
            for k in keys:
                rebuilt.setdefault(k, strings[k])
        data["player"] = rebuilt
        locale_file.write_text(
            json.dumps(data, indent=2, ensure_ascii=False) + "\n"
        )
        print(f"{locale_file.name}: +{len(missing)} keys")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
