"use client"

import { useCallback, useEffect, useRef, useState } from "react"

type Track = {
  id: string
  title: string
  artist: string
  artwork?: string | null
  duration?: number
}
type Session = {
  track: Track | null
  startedAt: number
  playing: boolean
  updatedAt: number
}
type LyricLine = { t: number; text: string }

const POLL_MS = 3000

function inDiscord() {
  if (typeof window === "undefined") return false
  const p = new URLSearchParams(window.location.search)
  return p.has("frame_id") || p.has("instance_id")
}

export default function ActivityClient() {
  const [channelId, setChannelId] = useState<string | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [lyrics, setLyrics] = useState<LyricLine[]>([])
  const [line, setLine] = useState("")
  const [status, setStatus] = useState("Connecting to Discord…")
  const [audioOn, setAudioOn] = useState(false)

  const audioRef = useRef<HTMLAudioElement | null>(null)
  const trackIdRef = useRef<string | null>(null)

  // ---------- Discord Embedded App SDK bootstrap ----------
  useEffect(() => {
    let cancelled = false
    async function boot() {
      try {
        const cfg = await fetch("/api/activity/token").then((r) => r.json())
        if (!cfg?.clientId) {
          setStatus("Discord app not configured (DISCORD_CLIENT_ID missing on the web service).")
          return
        }
        let chId: string | null = null
        if (inDiscord()) {
          const { DiscordSDK } = await import("@discord/embedded-app-sdk")
          const sdk = new DiscordSDK(cfg.clientId)
          await sdk.ready()
          const { code } = await sdk.commands.authorize({
            client_id: cfg.clientId,
            response_type: "code",
            state: "",
            prompt: "none",
            scope: ["identify"],
          })
          const tok = await fetch("/api/activity/token", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ code }),
          }).then((r) => r.json())
          if (!tok?.access_token) throw new Error(tok?.error || "token exchange failed")
          await sdk.commands.authenticate({ access_token: tok.access_token })
          chId = sdk.channelId
          setStatus(chId ? "" : "Open this Activity inside a voice channel.")
        } else {
          // outside Discord: allow ?channelId= for local testing
          chId = new URLSearchParams(window.location.search).get("channelId")
          setStatus(chId ? "" : "Open this Activity inside Discord, or pass ?channelId=.")
        }
        if (!cancelled) setChannelId(chId)
      } catch (e) {
        if (!cancelled) setStatus(`Activity init failed: ${e instanceof Error ? e.message : e}`)
      }
    }
    boot()
    return () => {
      cancelled = true
    }
  }, [])

  // ---------- poll the shared session ----------
  useEffect(() => {
    if (!channelId) return
    let stop = false
    const tick = async () => {
      try {
        const j = await fetch(
          `/api/activity/session?channelId=${encodeURIComponent(channelId)}`
        ).then((r) => r.json())
        if (!stop) setSession(j?.session || null)
      } catch {}
    }
    tick()
    const iv = setInterval(tick, POLL_MS)
    return () => {
      stop = true
      clearInterval(iv)
    }
  }, [channelId])

  // ---------- audio follows the session ----------
  useEffect(() => {
    const track = session?.track
    if (!track) {
      trackIdRef.current = null
      audioRef.current?.pause()
      return
    }
    if (trackIdRef.current !== track.id) {
      trackIdRef.current = track.id
      const a = audioRef.current
      if (!a) return
      a.src = `/api/music/stream/${track.id}`
      a.load()
    }
    const a = audioRef.current
    if (!a) return
    const target = session?.startedAt ? (Date.now() - session.startedAt) / 1000 : 0
    if (Number.isFinite(target) && Math.abs((a.currentTime || 0) - target) > 4) {
      a.currentTime = Math.max(0, target)
    }
    if (session?.playing && audioOn) a.play().catch(() => {})
    if (!session?.playing) a.pause()
  }, [session, audioOn])

  // ---------- lyrics for the current track ----------
  useEffect(() => {
    const track = session?.track
    if (!track) {
      setLyrics([])
      return
    }
    let cancelled = false
    fetch(
      `/api/lyrics-sync?title=${encodeURIComponent(track.title)}` +
        `&artist=${encodeURIComponent(track.artist)}&duration=${track.duration || 0}`
    )
      .then((r) => r.json())
      .then((j) => {
        if (cancelled || j?.status !== "synced" || !j.content) return
        if (j.format === "richsync") {
          const lines = (JSON.parse(j.content) as { ts: number; l: { c: string }[] }[])
            .map((l) => ({ t: Number(l.ts) || 0, text: (l.l || []).map((w) => w.c).join("").trim() }))
            .filter((l) => l.text)
          setLyrics(lines)
        } else {
          const lines = String(j.content)
            .split("\n")
            .map((raw) => {
              const m = raw.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/)
              return m ? { t: Number(m[1]) * 60 + Number(m[2]), text: m[3].trim() } : null
            })
            .filter(Boolean) as LyricLine[]
          setLyrics(lines)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [session?.track?.id])

  // ---------- lyric clock rides the audio element ----------
  useEffect(() => {
    const iv = setInterval(() => {
      const pos = audioRef.current?.currentTime || 0
      let cur = ""
      for (const l of lyrics) {
        if (l.t <= pos) cur = l.text
        else break
      }
      setLine(cur)
    }, 500)
    return () => clearInterval(iv)
  }, [lyrics])

  const unlock = useCallback(() => {
    setAudioOn(true)
    audioRef.current?.play().catch(() => {})
  }, [])

  const track = session?.track || null

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-[#0b0b0d] text-white">
      <audio ref={audioRef} preload="auto" />
      {track?.artwork ? (
        <div
          className="absolute inset-0 scale-125 opacity-30 blur-3xl"
          style={{ backgroundImage: `url(${track.artwork})`, backgroundSize: "cover", backgroundPosition: "center" }}
        />
      ) : null}
      <div className="relative flex h-full flex-col items-center justify-center gap-6 px-8 text-center">
        <div className="text-xs uppercase tracking-[0.3em] text-white/40">Liner Activity</div>
        {track?.artwork ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={track.artwork}
            alt=""
            className="h-64 w-64 rounded-3xl object-cover shadow-2xl shadow-black/60"
          />
        ) : (
          <div className="grid h-64 w-64 place-items-center rounded-3xl bg-white/5 text-6xl">♪</div>
        )}
        <div>
          <div className="text-2xl font-bold">{track?.title || "Nothing playing"}</div>
          <div className="text-white/50">{track?.artist || status || "Use .play in the voice channel"}</div>
        </div>
        <div className="min-h-16 max-w-3xl text-xl font-medium leading-snug text-white/90">
          {line || (lyrics.length ? "♪ …" : "")}
        </div>
        {!audioOn ? (
          <button
            onClick={unlock}
            className="rounded-full bg-white px-6 py-2 text-sm font-semibold text-black"
          >
            Tap to enable audio
          </button>
        ) : (
          <div className="flex items-center gap-2 text-xs text-white/40">
            <span className={`inline-block h-2 w-2 rounded-full ${session?.playing ? "bg-emerald-400" : "bg-white/20"}`} />
            {session?.playing ? "playing in sync" : "paused"}
          </div>
        )}
      </div>
    </div>
  )
}
