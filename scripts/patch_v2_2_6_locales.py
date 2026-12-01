#!/usr/bin/env python3
"""v2.2.6 locale additions to liner-app en.json:
- login.web_signup_*: the web-port register page is replaced with a
  "you can't create an account here" card pointing at tryliner.fun
- settings.discord.web.email_not_token: friendly guard when the account
  email is pasted into the Discord RPC token field (the source of every
  "Invalid token (4004)" report)
Other locales fall back to English.
"""
import json
from pathlib import Path

EN = Path("/home/z/my-project/liner-app/src/languages/locales/en.json")
data = json.loads(EN.read_text())

login = data.setdefault("login", {})
login["web_signup_title"] = "You can\u2019t create an account here"
login["web_signup_body"] = (
    "The web port doesn\u2019t support sign-ups \u2014 create your account on "
    "tryliner.fun (or download the desktop Liner app), then come back and sign in."
)
login["web_signup_cta"] = "Open tryliner.fun"

discord_web = data["settings"]["discord"]["web"]
discord_web["email_not_token"] = (
    "That looks like an email address \u2014 a Discord token never contains \u201c@\u201d. "
    "Copy the token itself (User Settings \u2192 Advanced \u2192 Developer Mode, then "
    "right-click the app \u2192 Copy Token)."
)

EN.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")
print("en.json updated: login.web_signup_* (3 keys), settings.discord.web.email_not_token")
