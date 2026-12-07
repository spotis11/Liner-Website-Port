#!/usr/bin/env bash
# Rebuild the gitignored .env after the sandbox rebuild (values from the
# owner's supplied secrets + .env.production public config + fresh keys).
# Values are never printed — only key names.
set -euo pipefail
cd /home/z/my-project

DB_MIRROR_KEY=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
ADMIN_GATE=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
SVC_EMAIL=$(cat .secrets/liner_service_email)
SVC_PASS=$(cat .secrets/liner_service_pass)

cat > .env <<EOF
DATABASE_URL=file:/home/z/my-project/db/custom.db

# --- upstream Liner service identity (owner-supplied 2026-12-07) ------------
# the relay's own upstream session: edge/key, radio, playback, profiles and
# the lyrics identity ride this account (see linerUpstreamService.ts)
LINER_SERVICE_EMAIL=${SVC_EMAIL}
LINER_SERVICE_PASS=${SVC_PASS}

# --- Discord OAuth (public client id; the portal secret is lost — the flow
#     retries PKCE-only when the secret is absent or rejected) ---------------
DISCORD_CLIENT_ID=1552617559675633664
DISCORD_PUBLIC_BASE=https://liner-web-liner-bot-f3eq.running.sh
DISCORD_REDIRECT_URI=https://liner-web-liner-bot-f3eq.running.sh/api/auth/discord/callback

# --- fresh keys (the masked service vars are unrecoverable; regenerated) ---
DB_MIRROR_EXPORT_KEY=${DB_MIRROR_KEY}
ADMIN_GATE_SECRET=${ADMIN_GATE}

# --- mail identity (SMTP_PASS unrecoverable — the mailer degrades) ---------
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=linersystem22@gmail.com
MAIL_FROM=Liner System <linersystem22@gmail.com>
MAIL_PUBLIC_BASE_URL=https://liner-web-liner-bot-f3eq.running.sh

# --- hosted bots (public health endpoints) ---------------------------------
HOSTED_BOT_HEALTH_URL=https://liner-bot-e4ll.running.sh/health
HOSTED_ALFREDO_HEALTH_URL=https://alfredo-bot-liner-bot-pwdq.running.sh/health
EOF
chmod 600 .env
echo ".env rebuilt — keys present:"
grep -oE '^[A-Z_]+' .env | tr '\n' ' ' | head -c 400; echo
