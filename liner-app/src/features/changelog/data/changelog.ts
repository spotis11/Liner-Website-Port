// Liner web-port changelog.
//
// One entry per release — the sidebar Changelog button shows exactly what was
// added or fixed after every website update. Dates are ISO; newest first.

export type ChangelogEntryType = "added" | "fixed" | "changed";

export interface ChangelogEntry {
  type: ChangelogEntryType;
  text: string;
}

export interface ChangelogRelease {
  version: string;
  date: string;
  title: string;
  entries: ChangelogEntry[];
}

export const CHANGELOG: ChangelogRelease[] = [
  {
    version: "2.7.2",
    date: "2027-01-01",
    title: "Liner Wrapped is here — your year in music, plus the official v2.3.0 polish",
    entries: [
      {
        type: "added",
        text: "Liner Wrapped: your year in music as a story — open it from the new card leading your Home mixes. It replays your top tracks and artists, total minutes, your most-played day and hour, skips, loyalty and romance facts, with the year's songs playing through the slides. Same listening data as the official app; website accounts get their report from the listening history kept on this site.",
      },
      {
        type: "added",
        text: "NexRouter Staff badge: the little Saturn next to the Liner Web Owner badge on @jayzeyluna.",
      },
      {
        type: "fixed",
        text: "Discord RPC survives long sessions now: presence refreshes on every heartbeat, dead sockets are detected and reconnected — including Discord's periodic reconnect requests, which used to silently kill the RPC after 30–60 minutes — and a hung artwork lookup can no longer wedge it.",
      },
      {
        type: "fixed",
        text: "The theme circle reaches the corners on scaled displays (ported from official Liner v2.3.0).",
      },
      {
        type: "fixed",
        text: "Profile widget thumbnails crop the black bars off video stills (ported from official Liner v2.3.0).",
      },
      {
        type: "fixed",
        text: "The outage dialog asks three times before it shows — one slow or dropped probe no longer scares anyone (ported from official Liner v2.3.0).",
      },
    ],
  },
  {
    version: "2.6.9",
    date: "2026-12-27",
    title: "Custom AI providers, real Discord status — the translator works again",
    entries: [
      {
        type: "added",
        text: "Settings → AI Translate gains a Custom (OpenAI) provider: paste any OpenAI-compatible base URL, the model ID (e.g. gpt-6.3-astra) and your API token, then hit Test. Your calls go straight from the browser to your provider — nothing is stored on the site, and the built-in Liner AI stays as the zero-config default.",
      },
      {
        type: "fixed",
        text: "The Discord \"Discord app\" status row now shows your real account: the avatar and username come from the connected gateway session instead of a status that said \"Rich Presence is on, waiting for the Discord app\" forever.",
      },
      {
        type: "fixed",
        text: "The Status line dropdown reaches the presence engine now. Picking \"Liner\" actually reads \"Liner Website Port By JayJoice\" on Discord (it used to keep showing the artist name — the engine never received your display settings), and every other choice updates the presence instantly.",
      },
      {
        type: "changed",
        text: "The Unofficial-method warning in Settings → Discord RPC no longer carries a GitHub repo link.",
      },
    ],
  },
  {
    version: "2.6.8",
    date: "2026-12-26",
    title: "AI Translate panel opens — Discord token field and warning return",
    entries: [
      {
        type: "fixed",
        text: "The AI Translate panel opens again. Pressing the chip threw \"parameter 1 is not of type 'Node'\" — the language list was handed to the DOM builder as an array and appended as one invalid node, so the panel never rendered. The builder now flattens lists properly.",
      },
      {
        type: "fixed",
        text: "Settings → Discord RPC shows the token field and the warning again. The \"Connect with Discord\" section (Paste your Discord token, the amber \"Unofficial method — Discord may treat this connection as a self-bot\" warning, Connect/Disconnect) was gated on the desktop bridge existing, and the web shell defines that bridge — so the website hid the whole section. It now always shows on the web, with the Liner Website Port GitHub link inside the warning.",
      },
      {
        type: "changed",
        text: "Discord presence is driven by the app's own web-RPC engine now. It connects from your stored token at boot and receives playback state directly, so the status line actually shows what plays. Picking \"Liner\" in the status-line dropdown reads \"Listening to Liner Website Port By JayJoice\". The old shim engine stands down instead of opening a second gateway session on the same token.",
      },
    ],
  },
  {
    version: "2.6.7",
    date: "2026-12-26",
    title: "AI Translate docks in the corner row — no more floating chip",
    entries: [
      {
        type: "fixed",
        text: "AI Translate sits where it belongs now. The chip is mounted INSIDE the app's own top-right corner container — the same row the Liner Sync pill lives in — so it stands docked beside Liner Sync (left of it, the corner spot stays Liner Sync's) and, when Liner Sync is hidden by syllable-synced lyrics, it is the only chip there: it takes the corner's place. The previous build floated the chip as an overlay and glued it by measurement, which landed it on the wrong side (top-left) hovering over the lyrics. No overlay anymore: the app's own container positions the row, so the chip rides every notch animation.",
      },
    ],
  },
  {
    version: "2.6.6",
    date: "2026-12-26",
    title: "AI Translate returns beside Liner Sync — real Google sign-in — safer Discord RPC",
    entries: [
      {
        type: "added",
        text: "AI Translate is back in the fullscreen player. It sits beside the Liner Sync pill while that is shown (untimed lyrics): the two chips share the corner row. When Liner Sync is absent — the lyrics are syllable-synced and need no sync button — AI Translate takes its place in the corner alone. The translate panel works as before: Liner AI or Google, synced to the song.",
      },
      {
        type: "fixed",
        text: "Google sign-in actually signs you in. The button now runs the real tryliner.fun Google flow — a fresh OAuth attempt is created on every click (the same client and callback the official site uses), Google opens in a new tab, and the tokens arrive in this tab automatically. The old behavior (a stale link, \"invalid or expired\") is gone: nothing is pasted or reused anymore.",
      },
      {
        type: "changed",
        text: "Discord RPC (user-token method) got safer. The gateway session now identifies exactly like the official desktop client instead of a custom \"Liner Web\" browser string — the classic flag that got tokens checked. Reconnects back off politely with jitter, server delays are respected, and rejected tokens are never retried on a loop. The unofficial-method warning in Settings stays: user tokens remain against Discord's ToS.",
      },
    ],
  },
  {
    version: "2.6.5",
    date: "2026-12-09",
    title: "Miniplayer is back in Playback settings",
    entries: [
      {
        type: "added",
        text: "Miniplayer. Playback settings has the switch again: with it on, switching to another tab opens a small always-on-top player (Chromium's Document Picture-in-Picture) and coming back closes it, and the player bar grows a miniplayer button. Off hides the button and closes any open mini window.",
      },
    ],
  },
  {
    version: "2.6.4",
    date: "2026-12-09",
    title: "Google Authenticator on the account tab",
    entries: [
      {
        type: "added",
        text: "Google Authenticator. The account tab has a new row with a Set up button: it shows a QR code (and the manual key) for the authenticator app, then confirms the first 6-digit code. Once it is on, signing in asks for a code from the app instead of an emailed one, and Manage turns it back off.",
      },
    ],
  },
  {
    version: "2.6.3",
    date: "2026-12-08",
    title: "Romanize survives a translator outage — every alphabet covered",
    entries: [
      {
        type: "fixed",
        text: "Korean, Japanese, Chinese and Arabic lyrics romanize even when the AI translator is unreachable. The server now carries fixed transliteration tables for every script Romanize promises — Cyrillic, Hangul, Kana, Arabic and per-character pinyin for Chinese — so a translator outage degrades to letter-by-letter Latin text instead of an error. The old z.ai relay hop is retired too: no more wasted seconds on a dead endpoint.",
      },
      {
        type: "fixed",
        text: "Syllable walking restored for CJK sheets on this build: Hangul syllables, kana morae and Chinese characters each carry their own slice of the line's timing, so the highlight moves one syllable at a time on Korean, Japanese and Chinese lyrics.",
      },
    ],
  },
  {
    version: "2.6.2",
    date: "2026-12-08",
    title: "Romanize works on Russian lyrics again",
    entries: [
      {
        type: "fixed",
        text: "Russian (and Ukrainian, Serbian and the rest of Cyrillic) lyrics romanize even when the AI translator is unreachable. The server now falls back to a fixed Cyrillic transliteration table instead of returning nothing, so Russian lines get their Latin transcription under the original words. The romanized row still sits under the line, under the translation when both are on.",
      },
    ],
  },
  {
    version: "2.6.1",
    date: "2026-12-08",
    title: "Every lyrics sheet lights up syllable by syllable",
    entries: [
      {
        type: "fixed",
        text: "Syllable sync for lyrics without spaces between words. Korean, Japanese and Chinese lines were lit as one block because the canvas had no syllable boundaries to animate; each character is now its own timed token, so the highlight walks the line one syllable at a time.",
      },
      {
        type: "fixed",
        text: "Liner Sync now shows up on line-synced sheets too, not only on untimed ones. A sheet that already glows line by line can still be upgraded to word timing, and the pill stays hidden only when the loaded lyrics already carry real word parts.",
      },
      {
        type: "fixed",
        text: "The sync engine keeps Evi's word start times. Every word of a line used to share the line's start, so a synced line lit all at once; each word now carries its own start offset.",
      },
    ],
  },
  {
    version: "2.6.0",
    date: "2026-12-08",
    title: "Romanize lyrics — and the update popup works again",
    entries: [
      {
        type: "added",
        text: "Romanize — a new Playback settings toggle, on by default. Lyrics written in other alphabets (Arabic, Russian, Korean, Chinese, Japanese and more) now carry a Latin-script transcription on its own row under the original line, so you can sing along by sound while the meaning stays one translation away. It uses the Liner AI engine, remembers every song it has romanized, and turns off with one switch.",
      },
      {
        type: "fixed",
        text: "The update popup actually pops now. Detection compared only the version string, and same-version rebuilds (like the Liner Sync button fix) shipped the same number with new code — the client saw “no change” and stayed quiet forever. The updater now carries a build identity too: every deploy, version bump or not, greets you with what changed.",
      },
    ],
  },
  {
    version: "2.5.2",
    date: "2026-12-08",
    title: "Liner Sync takes the corner — updates greet you again",
    entries: [
      {
        type: "changed",
        text: "The fullscreen player's corner button is now Liner Sync — the small Liner logo next to the name. It replaces the AI Translate button (which stays in Settings) and carries the lyrics sync engine: it appears only while the loaded lyrics carry no timing, and one click lines the words up with the music through Evi's catalog, LRCLIB's volunteer database or a queued Evi sync job.",
      },
      {
        type: "fixed",
        text: "The ColorOS-style update screen greets you again: a deploy that lands while you are away now shows the one-time “Update successful — What's new” card on your next visit. Updates used to apply silently — the freshly served page could never see itself as “an update available”, so neither the download card nor the what's-new screen ever appeared.",
      },
    ],
  },
  {
    version: "2.5.1",
    date: "2026-12-08",
    title: "Lyrics won't sync? Sync them — powered by Evi",
    entries: [
      {
        type: "added",
        text: "A new Sync lyrics button appears in the fullscreen player's notch — and only when the loaded lyrics carry no timing. One click asks the new sync engine to find timed lyrics for exactly this track: it reads Evi's catalog (the native app's own lyrics service, word-level timings included) and falls back to LRCLIB's volunteer-synced database, converting whatever it finds into the format the player already renders.",
      },
      {
        type: "added",
        text: "When nobody has synced the track yet, the engine queues a real sync job on Evi's own workers (the site stays connected to the owner's Evi account server-side) and quietly polls until the timing lands — the same “Synced by Evi” flow the native app shows. The synced result is remembered in the lyrics cache, so the next play of the track opens timed right away.",
      },
    ],
  },
  {
    version: "2.5.0",
    date: "2026-12-08",
    title: "A code from your email guards every sign-in",
    entries: [
      {
        type: "added",
        text: "Email verification codes are here: every sign-in and every new registration now asks for a 6-digit code that Liner emails you before the session opens. Wrong password or not, nobody gets in without your inbox — the code works once and for 10 minutes, with a re-send button (60 s cooldown) and a clear “check your spam folder” hint on the screen and in the mail.",
      },
      {
        type: "added",
        text: "The verification screen follows GitHub's device-verification layout in Liner's own style: masked email address, code expiry time, single code field with a Verify button and a Having-trouble card. The codes arrive from the Liner system mailbox in a new dark one-pager built around the code itself.",
      },
      {
        type: "fixed",
        text: "Behind the scenes the pending sign-in is sealed (AES-256-GCM) until the code checks out, wrong-code attempts cap at five, and the mail transport failure blocks the sign-in loudly instead of ever letting a session through unguarded.",
      },
    ],
  },
  {
    version: "2.4.0",
    date: "2026-12-07",
    title: "Sign up for real — and Google joins",
    entries: [
      {
        type: "added",
        text: "Google joins the sign-in screen — three ways in now: Discord, Google and Guest. Google runs on the official Liner sign-in flow: when your Liner account already has Google linked it signs you straight in; the first time it offers to connect the right account or create a new one with your email.",
      },
      {
        type: "added",
        text: "Creating an account on the website works again — the “You can’t create an account here” wall is gone and the real sign-up form (email, password, confirm) is back, registering your account for good.",
      },
      {
        type: "fixed",
        text: "Radio stations, track playback and the session edge key answer again for website accounts: the relay now signs these upstream calls with its own Liner service identity, so guest and Discord listeners get stations and streams instead of endless 503s — and streams come from the fast CDN path that browsers can actually play.",
      },
    ],
  },
  {
    version: "2.3.6",
    date: "2026-12-05",
    title: "The little things, cleaned up",
    entries: [
      {
        type: "fixed",
        text: "The What's new list no longer writes its labels on top of the text — in the update card and on the welcome screen the FIXED/ADDED tags used to sit right on the first line of their note once the app had loaded (the tag's own class name collided with a stylesheet utility that means position:fixed); the tags now keep to their own column.",
      },
      {
        type: "fixed",
        text: "The console is quieter: the background device-save downloader no longer throws “savedTracksSave is not a function” for every liked track on the website — the web bridge answers the desktop-only save calls with a graceful no-op, so the sync quietly stands down instead of erroring and retrying five times per track.",
      },
    ],
  },
  {
    version: "2.3.5",
    date: "2026-12-05",
    title: "Updates that get out of your way",
    entries: [
      {
        type: "added",
        text: "The update screen can be minimized into a small floating bubble — press the new “–” button and keep listening while the update downloads in the background. The bubble mirrors the live progress, turns green when everything is ready, and stays in the corner until you actually refresh.",
      },
      {
        type: "fixed",
        text: "The fine print is honest now: “you can keep using this window” no longer means the update card holds the whole page hostage — minimizing it hands the window back while the download and the optimizing steps keep running, and one tap on the bubble brings the card back.",
      },
    ],
  },
  {
    version: "2.3.4",
    date: "2026-12-04",
    title: "The update flow goes ColorOS, the PWA is back",
    entries: [
      {
        type: "added",
        text: "The update flow is a real staged experience now: the update screen shows the Liner logo, the version and the release notes ColorOS-style; after the download the page does NOT refresh by itself — the splash says \"update finished, let us prepare everything and optimize for a better experience\" while the new files are really applied, then asks you to refresh. After the refresh a one-time \"update is done\" screen greets you — ready to listen some music? — with a Let's go! button.",
      },
      {
        type: "added",
        text: "PWA is back: the app is installable again (manifest, theme color, app icons) and the root service worker is registered once more — the offline shell and the cover cache work on every route. The updater's version manifest is explicitly excluded from the worker's caches so updates keep landing.",
      },
      {
        type: "fixed",
        text: "The AI Translate pill in the fullscreen player is a real toggle now — pressing it switches the app's own AI translate feature on and off (the same switch Settings → AI Translate drives) and lights up while translation is active. The old disconnected translate panel is gone.",
      },
      {
        type: "fixed",
        text: "The About card no longer says \"website port by JayJoice\" twice on the client line, and the \"You are running the latest version\" banner after a check is gone — the check timestamp stays.",
      },
      {
        type: "fixed",
        text: "Turning the Lyrics pill off now really silences the top notch: the \"no lyrics found\" status only shows while lyrics are toggled on and none were found for the song.",
      },
      {
        type: "fixed",
        text: "Console noise cleanup: the realtime websocket no longer retries a 503 handshake all session long on the website, the local arRPC bridge probe (the ws://127.0.0.1:1337 errors) is opt-in via localStorage.liner_web_arrpc=\"1\", and the empty-body YouTube config call is answered server-side instead of failing with 400.",
      },
    ],
  },
  {
    version: "2.3.3",
    date: "2026-12-02",
    title: "The original lyrics are back",
    entries: [
      {
        type: "changed",
        text: "The fan lyric themes are gone completely — the fullscreen lyrics are the app's original canvas again, on every device. A theme picked in an older build is erased on update.",
      },
    ],
  },
  {
    version: "2.3.2",
    date: "2026-12-02",
    title: "AI Translate back in the corner, Styles chip gone",
    entries: [
      {
        type: "changed",
        text: "The Styles button (lyric themes) is gone from the fullscreen top notch — the notch is back to the app's own controls.",
      },
      {
        type: "fixed",
        text: "AI Translate is back in the top-right corner of the fullscreen player, mirrored against the close notch. The invisible app-side notch that never showed is removed; the corner button is now provided directly and always appears with the notch.",
      },
    ],
  },
  {
    version: "2.3.1",
    date: "2026-12-02",
    title: "Styles lands beside Genius for real",
    entries: [
      {
        type: "fixed",
        text: "The Styles chip never actually sat beside Genius: the notch's two invisible glass layers fooled the fan layer's detector, so the chip was appended outside the row where it could not be seen. It now goes exactly where it belongs — right after the Genius button, separated by a divider.",
      },
      {
        type: "changed",
        text: "AI Translate in the fullscreen top-right corner is the app's own button; the fan layer only injects its fallback pill when that button is genuinely missing.",
      },
    ],
  },
  {
    version: "2.3.0",
    date: "2026-12-02",
    title: "Updates install inside the app",
    entries: [
      {
        type: "added",
        text: "The app now delivers its own updates: when a new build lands on the server, a screen offers it with the version number — one click downloads it with a real progress bar and per-file logs, a short \u201cGetting ready\u201d step verifies the download, and the new version takes over on its own.",
      },
      {
        type: "changed",
        text: "The optional boot splash setting is gone. The splash now exists only to deliver an update — with no update pending the app starts instantly, exactly like before.",
      },
    ],
  },
  {
    version: "2.2.9",
    date: "2026-12-02",
    title: "Deploy embed buttons actually render now",
    entries: [
      {
        type: "fixed",
        text: "The deploy announcement's Open Liner / View commit buttons still didn't show: Discord silently ignores the components field on non-application-owned webhooks unless the request carries with_components=true. The deploy script now sends that param — the two link buttons render for real.",
      },
    ],
  },
  {
    version: "2.2.8",
    date: "2026-12-01",
    title: "One changelog, deploy posts with links, optional boot splash",
    entries: [
      {
        type: "fixed",
        text: "The sidebar showed the Changelog button twice — the fan layer still injected its own next to the app's native one. The duplicate is gone: one Changelog button, opening the app's own release notes.",
      },
      {
        type: "fixed",
        text: "Deploy announcements in Discord now carry two real link buttons — Open Liner (straight to the site) and View commit (the commit on GitHub). Link buttons are accepted on incoming webhooks after all; the earlier \"buttons are dropped\" claim came from a bad test, and the copy links are gone now that real buttons render.",
      },
      {
        type: "added",
        text: "Appearance → boot splash: an optional Liner loading screen with the wordmark, a busy ring and cycling status lines. Off by default — turn it on in Settings → Appearance.",
      },
    ],
  },
  {
    version: "2.2.7",
    date: "2026-12-01",
    title: "Last.fm scrobbling lands in Settings",
    entries: [
      {
        type: "added",
        text: "Settings \u2192 Last.fm (right next to Discord RPC): connect your own Last.fm API account, scrobble every track once it passes the halfway point, and keep your profile's \u201cnow playing\u201d in sync while you listen.",
      },
      {
        type: "added",
        text: "Credentials and the Last.fm session live on your device only \u2014 scrobbles are signed in the browser and sent straight to Last.fm, with nothing stored on any server.",
      },
      {
        type: "changed",
        text: "Deployments announce themselves: every finished running.sh deploy now posts the deployment id, the GitHub commit behind it and the newest changelog entries to Discord, with links to the site and running.sh.",
      },
    ],
  },
  {
    version: "2.2.6",
    date: "2026-12-01",
    title: "Sign-up points the right way, logout responds instantly",
    entries: [
      {
        type: "changed",
        text: "Clicking \u201cCreate account\u201d on the web port now says plainly that accounts can't be created here \u2014 with a direct link to tryliner.fun (or the desktop app) instead of a form that goes nowhere.",
      },
      {
        type: "fixed",
        text: "Logging out no longer feels stuck: the login screen appears the moment you confirm, while the teardown finishes in the background.",
      },
      {
        type: "fixed",
        text: "Settings \u2192 Discord RPC: pasting an email into the token field now explains itself instead of failing with \u201cInvalid token (4004)\u201d, and the browser no longer autofills emails into the token field or the settings search box.",
      },
      {
        type: "fixed",
        text: "The lyrics pane shows up instantly when the Lyrics button is toggled back on \u2014 the canvas is no longer torn down and rebuilt on every toggle.",
      },
    ],
  },
  {
    version: "2.2.5",
    date: "2026-12-01",
    title: "The wave is back, Discord RPC works again, login no longer crashes",
    entries: [
      {
        type: "added",
        text: "The sound visualizer returns behind the fullscreen player — real bars/wave riding the post-effects audio output, tinted by the cover artwork, with an Off / Bars / Wave control in Settings → Playback.",
      },
      {
        type: "fixed",
        text: "Opening the login page crashed the whole app with \u201cInvalid URL\u201d. The human-check frame now works on the same-origin web port.",
      },
      {
        type: "fixed",
        text: "Settings → Discord RPC shows real labels again instead of raw keys like settings.discord.web.section.",
      },
      {
        type: "fixed",
        text: "Discord Rich Presence connects again: bot tokens are now sent in the form the gateway expects, with an automatic retry on the alternate form before giving up.",
      },
      {
        type: "changed",
        text: "The top banner now points new users to tryliner.fun — the web port can't create accounts, so sign up there or download the desktop Liner app.",
      },
    ],
  },
  {
    version: "2.2.4",
    date: "2026-11-30",
    title: "Translations in their own direction, a settings tab that speaks",
    entries: [
      {
        type: "fixed",
        text: "AI-translated lyrics no longer read backwards: translations now lay out by their own script — Filipino under an Arabic line stays left-to-right, Arabic under an English line mirrors properly.",
      },
      {
        type: "fixed",
        text: "Settings → AI Translate shows real labels again instead of raw keys like settings.ai_translate.enable_label.",
      },
    ],
  },
  {
    version: "2.2.3",
    date: "2026-11-30",
    title: "Word-by-word translations, account switching that survives",
    entries: [
      {
        type: "fixed",
        text: "AI-translated lyrics now glow word by word, each word riding the timing of the original word sung at that moment — the whole row no longer lights up at once.",
      },
      {
        type: "fixed",
        text: "Switching accounts no longer fails with \u201cinvalid token\u201d: saved sessions always keep their newest refresh token, and if one still goes stale the account's recovery credential re-signs it in automatically.",
      },
    ],
  },
  {
    version: "2.2.2",
    date: "2026-11-30",
    title: "Lyrics toggle back in place, translations that sing",
    entries: [
      {
        type: "fixed",
        text: "The Lyrics on/off toggle now lives in the top-left notch, right beside the collapse arrow — it used to float over the volume slider in the bottom-left corner.",
      },
      {
        type: "fixed",
        text: "AI-translated lyrics glow in sync now: the translation row sweeps and glows with its original line while the song plays, exactly like the main words.",
      },
    ],
  },
  {
    version: "2.2.1",
    date: "2026-11-30",
    title: "Fullscreen player cleanup, synced translations, safer account switching",
    entries: [
      {
        type: "fixed",
        text: "The fake window controls (minimize / maximize / the ✕ button) are gone from the website — they used to float over the fullscreen player lyrics where they did nothing.",
      },
      {
        type: "fixed",
        text: "AI-translated lyrics stay in sync now: when the translation finished loading mid-song the view used to jump back to the first line and stop following the music.",
      },
      {
        type: "fixed",
        text: "Account switcher: “Add an account” no longer signs the current session out for real — it parks it (with its latest tokens) so switching back later always works.",
      },
      {
        type: "added",
        text: "Discord Rich Presence works in the browser without the desktop app — connect with your token in Settings → Discord and your status updates from the site.",
      },
      {
        type: "changed",
        text: "Cross-origin media, artist and lyrics fetches are routed through a same-origin proxy, removing most browser CORS failures.",
      },
    ],
  },
  {
    version: "2.2.0",
    date: "2026-11-30",
    title: "The official Liner 2.2.0 release is now the whole site",
    entries: [
      {
        type: "changed",
        text: "The entire app was rebuilt on the official Liner 2.2.0 desktop release — the same screens, layout, profile pages, friends and notifications as the real client. The old fan-built interface was retired.",
      },
      {
        type: "added",
        text: "Account switcher: Settings → Account can now save up to 10 accounts in this browser and switch between them instantly — nobody gets signed out, every account keeps its access.",
      },
      {
        type: "added",
        text: "The login screen is now exactly the official 2.2.0 one, with Continue with Discord and Continue as Guest built into it.",
      },
      {
        type: "added",
        text: "Everything you asked to keep stayed: AI Translate for lyrics with its on/off toggle in the player, the lyrics on/off button, this changelog, Discord sign-in, guest mode and your profile.",
      },
      {
        type: "changed",
        text: "The 12 lyric style themes were removed together with the old UI — lyrics now render in the official 2.2.0 style. Your sessions, likes and playlists carry over unchanged.",
      },
    ],
  },
  {
    version: "1.35.0",
    date: "2026-11-25",
    title: "The New UI is the whole site — every feature stays",
    entries: [
      {
        type: "changed",
        text: "The New UI (the redesigned fan build) is now the ONLY design of the site. The 0.2.20 beta renderer was retired from the website, and the old default design and the Material 3 design were removed along with the Appearance switcher — Settings → Appearance no longer offers a design choice because there is nothing to switch to.",
      },
      {
        type: "added",
        text: "Everything the site had is here: the changelog (this modal, from the sidebar clock icon), AI Translate for lyrics, Discord Rich Presence (Settings → Discord), the 12 lyric style themes (Settings → Lyrics), offline downloads, the fan relay, guest mode and the PWA.",
      },
      {
        type: "fixed",
        text: "Playback hardening carried over: every YouTube/SoundCloud media request (fetch, XHR and web workers included) rides the site's same-origin proxy, so tracks that 403'd in the browser play.",
      },
      {
        type: "changed",
        text: "Sessions and storage keys are unchanged — you stay signed in with the same account, likes and playlists as before.",
      },
    ],
  },
  {
    version: "1.21.0",
    date: "2026-11-18",
    title: "New login screen design (optional)",
    entries: [
      {
        type: "added",
        text: "A Login screen setting in Settings \u2192 Appearance lets you pick between the original Liner sign-in look (default) and a New evi-flavored redesign \u2014 three fanned gradient covers with hand-drawn sparks, an asterisk and a lime squiggle under the tagline, ported from the desktop redesign. Both designs keep the full sign-in toolkit: email Sign in / Create account, Continue with Discord and Continue as guest. Switching designs pops a Liner prompt (\u201cPlease refresh your page to apply changes.\u201d) \u2014 Okay hard-refreshes the page and you stay signed in.",
      },
    ],
  },
  {
    version: "1.20.0",
    date: "2026-11-12",
    title: "Liquid glass, alternate lyrics",
    entries: [
      {
        type: "added",
        text: "A new Liquid glass option in Settings → Appearance turns the player bar and the queue drawer into real refracting glass, rendered by the liquidGL WebGPU engine (with automatic WebGL and frosted-blur fallbacks): the page behind the glass bends and shifts through the pane, with bevelled edges, chromatic dispersion and moving specular highlights. Everything on the glass keeps working — buttons, the seek bar, the queue — because the live controls ride on top of the glass instead of being drawn into it, and the snapshot refreshes as you scroll or navigate so the refraction always tracks the page underneath. Off by default; one switch in Appearance, translated into all 12 languages.",
      },      {
        type: "added",
        text: "Multiple lyrics per track: the lyrics stream now offers up to three genuinely different matches from LRCLIB (the best match plus distinct alternates, deduplicated) instead of a single one — the provider switcher island in the fullscreen player lists each one, so you can flip between lyric versions like the original Liner desktop app.",
      },
    ],
  },  {
    version: "1.18.2",
    date: "2026-11-12",
    title: "Showcase covers the address bar with the bare domain",
    entries: [
      {
        type: "changed",
        text: "The showcase address-bar trick is now a full cover: instead of mutating a ?liner=... query, it sweeps everything after the domain — query string and #/route fragment alike — so the bar shows nothing but the bare domain (e.g. liner-music.space-z.ai/). It is all history.replaceState: no reload, the app keeps running on its current view, in-app navigation and back/forward are re-covered on the spot, and a refresh on the covered URL simply boots the site again (the server serves the app at /). Flipping the Moderation toggle now applies to the owner's own tab instantly — no refresh needed — and switching the mode off hands the real URL back to the router. Honest limits: while covered, a refresh lands on the app's home view instead of the hidden route, and the devtools network panel still shows the real requests.",
      },
    ],
  },
  {
    version: "1.18.1",
    date: "2026-11-12",
    title: "Showcase scrambles the address bar too",
    entries: [
      {
        type: "added",
        text: "Website showcase now also mutates everything after the domain in the browser's address bar: a ?liner=... query re-rolls into random junk every 400 milliseconds via history.replaceState — no reload, no navigation, refreshes and the back/forward buttons keep working, and turning the mode off restores a clean URL. The domain itself (liner-music.space-z.ai) can never change: browsers forbid every website from rewriting it, so the visible scramble covers everything a site is allowed to touch. Honest limits: a screenshot frame or the network panel still reveals the real address, and a copied link still opens the site.",
      },
    ],
  },
  {
    version: "1.18.0",
    date: "2026-11-12",
    title: "Website showcase",
    entries: [
      {
        type: "added",
        text: "Website showcase — the randomize-website mode, made for @jayzeyluna. From Moderation → Website showcase the site owner can flip it on and every visitor's browser tab title, plus the login wordmark, re-rolls into random letters every 40 milliseconds, live, until it is switched off again. Purely cosmetic: sign-in, playback, downloads and data all keep working normally while the name is glitching out.",
      },
    ],
  },
  {
    version: "1.17.0",
    date: "2026-11-11",
    title: "Desktop chrome removed",
    entries: [
      {
        type: "changed",
        text: "The leftover desktop-app window controls are gone — the fake minimize / maximize / close capsule in the header and the notch blob in the fullscreen player. This is a website: your browser already provides all the window buttons, so the app no longer pretends to be a desktop app.",
      },
      {
        type: "changed",
        text: "Under the hood: welcome and ban notification emails now retry automatically after a failed delivery (bad mail credentials, provider outage) — nothing is silently lost, and new accounts get their welcome email as soon as mail delivery works.",
      },
    ],
  },
  {
    version: "1.16.0",
    date: "2026-11-11",
    title: "Clearer sign-in errors + passwords for Discord accounts",
    entries: [
      {
        type: "fixed",
        text: "Registering with an email or username that already exists used to fail with a vague \"Something went wrong\". The site now tells you exactly what happened — and when that account was created with Discord, it points you at the Continue with Discord button instead. Trying a password on a Discord-created account now says the same thing instead of a misleading \"wrong password\".",
      },
      {
        type: "added",
        text: "Discord accounts can now add a password (Settings → Account → Security). After adding one you can sign in with your email or username and the password — no Discord needed. Accounts that already have a password can change it after confirming the current one.",
      },
    ],
  },
  {
    version: "1.15.0",
    date: "2026-11-11",
    title: "On this device",
    entries: [
      {
        type: "added",
        text: "The \"On this device\" feature from the Liner desktop app is here. Add your own MP3, FLAC, M4A, OGG, OPUS or WAV files with the Add files button, or just drop them anywhere in the window. Files live only in this browser on this computer — they are never uploaded to YouTube or Liner servers. Covers, artist and title tags are read automatically, duplicates are skipped, and everything works offline.",
      },
    ],
  },
  {
    version: "1.14.2",
    date: "2026-11-11",
    title: "Account survival, now bulletproof",
    entries: [
      {
        type: "fixed",
        text: "The account-survival system added in 1.14.1 had one remaining hole: the hosting gateway silently strips non-standard request headers, so the deploy-time database export kept getting rejected and some updates still reset accounts. The export key now travels through gateway-proof channels (the standard Authorization header plus a parameter fallback), so every update reliably carries your live account, sessions, playlists and likes over to the new version.",
      },
    ],
  },
  {
    version: "1.14.1",
    date: "2026-11-11",
    title: "Your account now survives website updates",
    entries: [
      {
        type: "fixed",
        text: "Deploying a new website version used to sign everyone out and wipe every account, playlist and like — the update package carried a stale database snapshot, so the live one was replaced on every deploy. The site now exports its live database during the build and restores it on the new version, so sessions stay valid: after an update you are still signed in with everything exactly where you left it.",
      },
    ],
  },
  {
    version: "1.14.0",
    date: "2026-11-11",
    title: "Sign in with Discord",
    entries: [
      {
        type: "added",
        text: "The login screen has a \"Continue with Discord\" button. One tap bounces you through Discord's own authorize screen and back — a website account is created automatically from your Discord profile (avatar, display name, username), or linked to your existing account when the emails match. The flow runs on Discord's official OAuth2 with a PKCE proof and a one-time state check, so nothing but Discord itself can complete a sign-in. Cancelled prompts and failures land back on a friendly error card with a way back to the sign-in form.",
      },
    ],
  },
  {
    version: "1.13.5",
    date: "2026-11-11",
    title: "Fullscreen player: vertical with lyrics, horizontal without",
    entries: [
      {
        type: "changed",
        text: "The fullscreen player shape now follows the Lyrics toggle again: with the lyrics pane on you get the classic vertical layout (cover art stacked above the timeline and controls, lyrics filling the right half), and turning the Lyrics pill off — or playing a track with no lyrics — settles into the compact horizontal layout with the cover beside the controls. The pane slide/fade choreography, the remembered preference and the AI translate button are unchanged.",
      },
    ],
  },
  {
    version: "1.13.4",
    date: "2026-11-11",
    title: "Fullscreen player: horizontal layout",
    entries: [
      {
        type: "changed",
        text: "The fullscreen player no longer stacks the cover art on top of the controls while lyrics are open. It now always uses the horizontal layout — cover art on the left with the title, timeline and transport controls beside it — while the lyrics fill the right half, matching the reference look. The Lyrics toggle choreography (pill press, pane slide, remembered preference) is unchanged, and the no-lyrics \"No lyrics found\" state keeps its compact horizontal arrangement.",
      },
    ],
  },
  {
    version: "1.13.3",
    date: "2026-11-11",
    title: "Website updates no longer sign you out",
    entries: [
      {
        type: "fixed",
        text: "Every website update used to wipe the live database with the build machine's stale copy — every session died (everyone signed out) and guest accounts lost their library. The deploy package no longer carries a database file: your data now stays on the server across updates, backed by a continuously-written JSON mirror that the server restores automatically if the database ever comes up empty (the same self-healing the ban list already had). Signed in once, signed in for good — updates included.",
      },
    ],
  },
  {
    version: "1.13.2",
    date: "2026-11-11",
    title: "The Lyrics button is back",
    entries: [
      {
        type: "added",
        text: "The fullscreen \"Lyrics\" pill is back — now inside the top-left glass notch next to the close button. Pressing it springs the pill, fires one expanding ring and slides the music glyph in while the lyrics pane choreographs away (0.5s expo curve, the pane slides + fades as the player glides back to center). Your choice is remembered across sessions, and the lyrics status in the top notch (switcher, \"No lyrics found\", instrumental, loading) only shows while the pane is open.",
      },
      {
        type: "fixed",
        text: "Finished the Local Music removal: the desktop half of the feature (local file import IPC and scheme) is gone for good, no dead imports left, and the storage settings no longer list a Local Music category. The type check now passes on a fresh checkout again.",
      },
    ],
  },
  {
    version: "1.13.1",
    date: "2026-11-10",
    title: "The fullscreen player is now the new one — and lyrics load again",
    entries: [
      {
        type: "changed",
        text: "The fullscreen player is the real new upstream player now, pixel for pixel: the fork's Song/Video tabs and the separate \"Lyrics\" on/off button are gone (the pane is always shown, exactly like the desktop app), the player column sits centered on the left and glides into a compact horizontal layout on short windows, and everything breathes with the upstream spring animations — cover, track info, timeline and controls all reflow together with framer-motion layout transitions. \"No lyrics found\", \"instrumental\" and the loading state now appear in the glass notch at the top center, the lyrics switcher moved into the same notch, and the background, glass frame and ambient layer are the upstream ones.",
      },
      {
        type: "changed",
        text: "Lyrics draw on the upstream canvas renderer (word-level sweep, free-scroll that hands back to autoscroll after a few seconds, tap a line to seek) with the AI Translate fork riding along: translated lines render as a subtitle under each line, the way the desktop shows native translations, and the AI toggle moved to its own glass notch at the top right.",
      },
      {
        type: "fixed",
        text: "Lyrics load again. The site backend used to answer every lyrics request with a clean 404, so the fullscreen player said \"Failed to load lyrics.\" for everything. The backend now streams real lyrics server-side from LRCLIB (open, no auth, exact-match first then ranked search) in the same event shape the desktop backend uses — line-synced LRC whenever the release has it, plain text otherwise, quality-scored against your track's title, artist and duration. The sound wave visualizer toggle still works for those who turned it on.",
      },
    ],
  },
  {
    version: "1.13.0",
    date: "2026-11-10",
    title: "Our own accounts + guest mode, a cleaner sidebar, and the newest fullscreen player",
    entries: [
      {
        type: "added",
        text: "Our own login system. Sign-up and sign-in no longer touch Liner's upstream servers (whose bot-wall made logging in impossible from many networks): accounts now live in this website's own database and are permanent — they survive restarts and republishes. Passwords are stored scrypt-hashed, sessions rotate their refresh tokens on every use, and your liked songs and playlists are stored per-account on the site too, so a logged-in library actually works end to end.",
      },
      {
        type: "added",
        text: "Guest mode. One tap on the new \"Continue as guest\" button on the login screen drops you straight into the app — no email, no password, no captcha. A guest is a real (private) account in the same database, so everything you do is kept for your next visit, not thrown away when the browser closes.",
      },
      {
        type: "changed",
        text: "The fork-only Downloads tab, the separate Local Music tab and the old 10-band equalizer modal are gone — the sidebar is back to the clean upstream set (Home, Search, Library, Changelog, Settings), local files stay reachable from the Library page, and the equalizer is the upstream quick picker in the player's tuning popup.",
      },
      {
        type: "changed",
        text: "The fullscreen player is synced with the newest upstream Liner: plain-text TTML lyrics now render as untimed lines instead of a blank pane, lyrics providers that return garbage (LRC headers, markup) are filtered out and the switcher auto-falls over to a provider that actually has text, the provider island stays available when the active provider has no text, and the mini player's progress bar eases through seeks and track changes instead of crawling for a second. The lyrics pill itself got a proper press animation — a springy tap, one expanding ring, and the music glyph sliding in as the pane choreographs across.",
      },
      {
        type: "changed",
        text: "No more CORS, ever. The app stopped talking to Liner's upstream API from the browser entirely: every remaining upstream-shaped request (home feed, explore, presence, history, saved collections, lyrics lookup) now goes to this website's own /v1 backend, same-origin and preflight-free, so nothing can be blocked by the upstream bot-wall any more. Daily mixes are built from your own liked tracks, and the popular list on Home and in the Library is now the site's most-liked tracks, straight from our database.",
      },
      {
        type: "fixed",
        text: "The home screen loads for everyone now. Our own /v1 backend only knows about this site's accounts, so a fresh visitor's home feed was all empty and just said \"couldn't load your home feed\". The empty sections now fall back to YouTube Music's own home screen (the same innertube API the desktop client Riff uses, through the site's same-origin proxy): Quick picks become \"Listening right now\" and \"Most listened of all time\", the New releases shelf becomes Top Albums, playlist carousels become Most saved, and four of them become playable Your Mixes — covers, artists and full track lists included. If YouTube's anonymous feed rotates without a track shelf, the charts playlist is fetched so the track sections always have content.",
      },
      {
        type: "fixed",
        text: "Playback hardening ported from upstream: a googlevideo host that simply cannot be reached now counts as a refused network (so you get the honest \"YouTube refused every audio stream from this network\" message instead of a dead-track error), signed-in TV failures are carried into the fallback error so nothing is silently swallowed, and the desktop build's CORS handling keeps credentialed headers only for Liner hosts so googlevideo SABR streams keep working.",
      },
    ],
  },
  {
    version: "1.12.2",
    date: "2026-11-02",
    title: "Maintenance mode — take the whole site down with one switch",
    entries: [
      {
        type: "added",
        text: "Maintenance mode. From the Moderation tab the site owner can now put the entire website behind a forced maintenance wall: a branded full-screen page (Liner logo, \"Currently on Maintenance!\", the possible reasons and a \"come back later\" note) that replaces the whole app — sign-in included — survives normal AND hard refreshes, and cannot be bypassed. Playback data APIs answer 503 while it is on, so nobody can listen even by skipping the UI. The wall re-checks every 30 seconds and lets everyone back in the moment maintenance is switched off; music already downloaded keeps playing locally once the wall is gone.",
      },
    ],
  },
  {
    version: "1.12.1",
    date: "2026-11-02",
    title: "Honest connection errors — you're online, the upstream isn't",
    entries: [
      {
        type: "fixed",
        text: "The web app no longer claims you are offline when you are not. Liner's servers are reached from your browser directly, and when they block your network or region (Cloudflare 403s) the old code fell through to a false \"You're offline\" plus generic network-error toasts. The connectivity probe now also checks this website's own backend: if it answers but Liner's upstream does not, you get the accurate message — \"Your internet works, but Liner can't reach its servers\" — with a VPN hint, while downloaded and local music keep playing.",
      },
      {
        type: "changed",
        text: "If Liner's upstream servers are unreachable from your network or region, a VPN to another region usually restores full functionality instantly — nothing on the website needs to change.",
      },
    ],
  },
  {
    version: "1.12.0",
    date: "2026-10-31",
    title: "Core updated to Liner v0.2.11 — and your liked songs are all here",
    entries: [
      {
        type: "changed",
        text: "The whole app core was updated to upstream Liner v0.2.11 (633 files): the redesigned home/library shell with keep-alive page transitions and history navigation island, the new offline-aware router, upgraded YouTube/innertube plumbing with request timeouts, the stricter audio-format check before caching, capped in-memory caches, the improved fullscreen visuals (ambient glow, glass blur options), a complete French translation and a brand-new Bahasa Indonesia locale — every web-port feature (downloads, download-all, AI translate, equalizer, local music, moderation, changelog) was re-integrated on top and the full 1,177-test suite passes.",
      },
      {
        type: "fixed",
        text: "Liked Songs showing only part of your library: liked tracks whose snapshot the server could not hydrate came back with an empty id, and all of those blank rows shared one React key — so React collapsed them into a single row and most of your songs simply vanished from the list. The loader now skips unhydrated entries, dedupes by id, and retries a flaky page once before giving up, so all 74 (or 740) of your songs show up.",
      },
      {
        type: "fixed",
        text: "Batch downloads now retry every track once automatically when a download hiccups (rate limits, dropped connections) before marking it failed — large Download-all batches finish cleanly instead of leaving scattered red rows.",
      },
      {
        type: "fixed",
        text: "F11 in the browser fullscreens the website again (the desktop-only handling no longer swallows it on the web), and the sidebar's Settings entry is back where it was.",
      },
    ],
  },
  {
    version: "1.11.0",
    date: "2026-10-31",
    title: "Download all — a whole collection in one tap",
    entries: [
      {
        type: "added",
        text: "A \"Download all\" button now sits next to Play on Liked Songs, every playlist, album and daily mix: one tap queues the entire collection for offline. The batch drains through the fast parallel downloader (2 songs at a time, 4 range requests each), and the button itself turns into a live \"Downloading 12/45\" counter so you always know where the batch is.",
      },
      {
        type: "added",
        text: "The queue drawer got its own download-all action too: the download arrow in the queue header saves everything lined up, with the same n/m progress right on the button. Songs already downloaded are skipped — press it again any time and it only fetches what's missing — and the button flips to a green checkmark once every song in the collection is on your device.",
      },
      {
        type: "changed",
        text: "Batch downloads stay polite: playback always gets the bandwidth first, each finished song is written to pinned storage immediately (so a completed album is safe even if you close the tab mid-batch), and any song that fails shows its red state on its own row for a one-tap retry.",
      },
    ],
  },
  {
    version: "1.10.0",
    date: "2026-10-31",
    title: "Take your music anywhere — offline downloads",
    entries: [
      {
        type: "added",
        text: "Every song now has a \"Download (offline)\" action: hover a row in Liked Songs, any playlist, search results, the artist page or the queue and hit the download arrow — or pick it from the ⋮ menu. The audio is fetched with parallel range requests (the same fast chunked engine the preload cache uses), validated, and stored in your browser's IndexedDB as a pinned, never-evicted copy.",
      },
      {
        type: "added",
        text: "Downloads play even with zero network: the player already prefers locally stored audio, so a downloaded song starts instantly on a plane, on mobile data, or when the upstream source is down. Progress shows right on the row (percent while streaming), and the sidebar has a new Downloads page listing everything you've saved with sizes, one-tap play, and per-song removal.",
      },
      {
        type: "added",
        text: "The website itself now works offline: a service worker caches the app shell and hashed bundles (network-first for the shell so deploys land instantly, cache-first for immutable assets), plus your cover art. Lose connection mid-session and the interface still loads — downloaded songs keep playing.",
      },
      {
        type: "changed",
        text: "Downloads are pinned and exempt from the audio cache limit — clearing the playback cache or hitting the 3 GB LRU ceiling can no longer take away a song you explicitly saved. Removing a download frees its space immediately.",
      },
    ],
  },
  {
    version: "1.9.2",
    date: "2026-10-29",
    title: "One player, not two — lyrics behave again",
    entries: [
      {
        type: "fixed",
        text: "The fullscreen player was silently mounted TWICE whenever it was opened as a page, stacking two identical lyric panes. Turning the lyrics off collapsed the hidden copy while the visible one stayed on screen — the \"I turned lyrics off and they just won't be gone\" bug. The player is now guaranteed to exist exactly once, so the Lyrics pill always controls what you actually see.",
      },
      {
        type: "fixed",
        text: "The duplicate also duplicated the translation engine: two hooks raced over the same request and the pane you were looking at could lose the race and show nothing. With a single player, the translation you trigger is the translation that appears.",
      },
      {
        type: "fixed",
        text: "Translation errors are now visible next to the AI button (in red) instead of hiding behind a hover tooltip, and clicking the AI button retries immediately. A failed OpenRouter call now tells you why instead of doing nothing.",
      },
      {
        type: "fixed",
        text: "Google Translate picked a new last-resort fallback: if the free Google endpoint and its backup are both unreachable, translations fall through to the built-in Liner AI translator instead of failing. The Tagalog connection test passes for every provider again.",
      },
      {
        type: "fixed",
        text: "The Liner AI provider card now shows the Liner logo itself — the app's own mark — instead of a generic gradient sparkle.",
      },
      {
        type: "added",
        text: "AI translations now join the karaoke glow: the line being sung lights up its translation in the same colour and soft glow as the original lyrics, then eases back when the line ends — no more frozen dim text under a glowing lyric.",
      },
      {
        type: "fixed",
        text: "The translation glow now lands ON the beat. braccato marks a line active about half a second before it is sung (so the view can scroll to it in time), and the first glow build keyed on that flag — so translations lit up noticeably early and faded out mid-word. The glow is now driven straight from the playback clock, brightening at the exact moment the line starts and dimming exactly when the next one begins, matching the original lyrics frame for frame.",
      },
      {
        type: "fixed",
        text: "Switching songs used to leave the next song with no translation at all — toggling the AI button off and on did nothing, and the only cure was closing and reopening the fullscreen player. A slow translation for the previous song was silently blocking every new song's request. Each song now fetches on its own, finished translations are always kept, and a failure is only shown while you are still on the song that failed.",
      },
      {
        type: "added",
        text: "English songs no longer \"translate\" into English: when the lyrics are already in the language you picked, the AI button stands down (dimmed, with a hint to pick another language) and nothing is fetched. Pick a different target language — Tagalog, Japanese, anything — and the same song translates normally again, no toggle needed.",
      },
      {
        type: "changed",
        text: "The same stand-down now covers EVERY language, not just English: Tagalog lyrics picked for Tagalog — or Spanish for Spanish, Japanese for Japanese, any match — dim the AI button with a \"Lyrics are already in …\" hint and skip the pointless translation, while any other target keeps the feature fully alive. Detection runs right on the lyrics text (script check first, then grammar words), and mixed-language sheets are never guessed, so nothing needed ever gets disabled.",
      },
      {
        type: "fixed",
        text: "The translation glow now lights up exactly when the WORDS are sung, not when the lyric line is stamped. Word-synced providers mark each line slightly early so the view can scroll ahead — but the glow build keyed on that stamp, so the translation brightened while the original line was still dark. The glow now starts at the first sung word's own timestamp (background choirs don't count), and keeps holding until the line hands over, exactly like the original lyrics do.",
      },
    ],
  },
  {
    version: "1.9.1",
    date: "2026-10-29",
    title: "AI Translate polish — off means off, in-sync lyrics",
    entries: [
      {
        type: "fixed",
        text: "Translations now actually appear under the lyrics. The renderer draws every karaoke line twice (a highlight copy plus the visible text), so the old text-matching injector never matched a single line — the translation was fetched, then thrown away. Lines are now matched by position, which is exact.",
      },
      {
        type: "fixed",
        text: "Turning AI Translate off now really removes the translated lines from the lyrics — before, they stayed on screen until the next song.",
      },
      {
        type: "fixed",
        text: "Lyrics stay in sync with the song after translations appear: line heights are re-measured the moment a translation lands, so autoscroll and karaoke timing no longer drift.",
      },
      {
        type: "fixed",
        text: "Switching translation language or provider swaps the lines immediately instead of keeping the old language on screen.",
      },
      {
        type: "fixed",
        text: "The connection test no longer cries \"Test failed\" for languages like Filipino — tiny phrases like \"Hello world\" are often left untranslated, so the test now uses full sentences.",
      },
      {
        type: "fixed",
        text: "OpenRouter, Gemini, OpenAI and Claude defaults moved to current models — the old default model had been retired upstream, which made OpenRouter translations fail. Failed model answers now show a clear error instead of silently doing nothing.",
      },
    ],
  },
  {
    version: "1.9",
    date: "2026-10-28",
    title: "AI Translate that actually translates",
    entries: [
      {
        type: "fixed",
        text: "AI Translate now really translates. The first version relied on Google's free endpoint, which silently refuses requests coming from web servers — so nothing ever appeared. Fixed at the root.",
      },
      {
        type: "added",
        text: "Liner AI — a built-in translator running on our own server. No API key, no setup, one request per song with natural phrasing. It is now the default and works for everyone.",
      },
      {
        type: "fixed",
        text: "Google Translate option: lyrics are now translated directly from your device instead of through our server, so the free Google option works again.",
      },
      {
        type: "changed",
        text: "Real brand logos everywhere in Settings → AI Translate: the official Google Translate and Gemini marks in full colour, plus the genuine OpenRouter, OpenAI, Claude and Ollama logos.",
      },
    ],
  },
  {
    version: "1.8",
    date: "2026-10-28",
    title: "AI lyrics translation",
    entries: [
      {
        type: "added",
        text: "AI Translate: see what a song is saying — translated lines now appear right under the original lyrics in the fullscreen player.",
      },
      {
        type: "added",
        text: "Six translators: Google Translate (free, no key needed), OpenRouter, Gemini, OpenAI, Claude and Ollama.",
      },
      {
        type: "added",
        text: "New Settings → AI Translate tab: pick a provider (with logos), target language, API keys, custom models, auto-translate and a connection test.",
      },
      {
        type: "added",
        text: "\"AI\" pill button in the lyrics pane to toggle the translation for the current song.",
      },
      {
        type: "added",
        text: "Translations are cached per song + language, so replaying a track never costs tokens again.",
      },
      {
        type: "added",
        text: "Changelog: this sidebar button. Every website update now lists what was added or fixed.",
      },
      {
        type: "fixed",
        text: "Local Music sidebar button hardened — it now navigates even if a stale overlay or cached page swallows the click. If the button ever felt dead for you, one hard refresh (Ctrl+Shift+R) puts you on the latest version for good.",
      },
    ],
  },
  {
    version: "1.7",
    date: "2026-10-28",
    title: "Deploy reliability overhaul",
    entries: [
      {
        type: "fixed",
        text: "Website updates no longer get stuck on \"Deploying…\" — the build no longer packages broken symlinked modules that crashed the server on boot.",
      },
      {
        type: "fixed",
        text: "Deploy packages slimmed from 157 MB to well under 100 MB by removing 31 generations of stale cached files (127 MB → 4.3 MB of app assets).",
      },
      {
        type: "changed",
        text: "Faster page loads: the app now always ships only the current build's files.",
      },
    ],
  },
  {
    version: "1.6",
    date: "2026-10-27",
    title: "Local Music rebuilt",
    entries: [
      {
        type: "added",
        text: "Local Music page: scan folders, drag & drop audio files, filter and sort your offline library.",
      },
      {
        type: "added",
        text: "Local tracks play straight from your browser storage — fully offline, with embedded cover art.",
      },
      {
        type: "fixed",
        text: "Scan failures now show a clear toast instead of failing silently.",
      },
    ],
  },
  {
    version: "1.5",
    date: "2026-10-26",
    title: "Sound wave visualizer",
    entries: [
      {
        type: "added",
        text: "Optional live sound wave in the fullscreen player, driven by the real audio graph (Settings → Playback to enable).",
      },
      {
        type: "fixed",
        text: "Visualizer stays perfectly in sync with play/pause and seeks.",
      },
    ],
  },
  {
    version: "1.4",
    date: "2026-10-25",
    title: "Website tools",
    entries: [
      {
        type: "added",
        text: "Announcement system: the site owner can broadcast messages to everyone.",
      },
      {
        type: "added",
        text: "User Finder: look up any account on the site (admin).",
      },
      {
        type: "added",
        text: "Moderation tools: ban/unban accounts and IPs (admin).",
      },
    ],
  },
  {
    version: "1.3",
    date: "2026-10-24",
    title: "Player polish",
    entries: [
      {
        type: "added",
        text: "Fullscreen player lyrics pane with word-level animations, romaji support and per-provider lyrics picker.",
      },
      {
        type: "added",
        text: "Lyrics offset control (±0.1s) persisted per track.",
      },
      {
        type: "changed",
        text: "Lyrics visibility now remembered between sessions, like the desktop app.",
      },
    ],
  },
];
