import { NextResponse } from "next/server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * Shared playback session for the Liner music Activity.
 *
 * The bot writes what it is playing in a voice channel; every Activity
 * iframe opened in that channel polls this and stays on the same clock.
 * In-memory per server instance - one instance serves this deployment.
 */
type Session = {
  track: {
    id: string
    title: string
    artist: string
    artwork?: string | null
    duration?: number
  } | null
  startedAt: number
  playing: boolean
  updatedAt: number
}

const sessions = new Map<string, Session>()

export async function GET(req: Request) {
  const channelId = new URL(req.url).searchParams.get("channelId") || ""
  const s = sessions.get(channelId) || null
  return NextResponse.json({ session: s })
}

/** POST { channelId, track?, startedAt?, playing? } - bot or activity client. */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null)
    const channelId = String(body?.channelId ?? "")
    if (!channelId) {
      return NextResponse.json({ error: "missing channelId" }, { status: 400 })
    }
    const prev = sessions.get(channelId) || {
      track: null,
      startedAt: 0,
      playing: false,
      updatedAt: 0,
    }
    const next: Session = {
      track: body?.track !== undefined ? body.track : prev.track,
      startedAt: body?.startedAt !== undefined ? Number(body.startedAt) : prev.startedAt,
      playing: body?.playing !== undefined ? !!body.playing : prev.playing,
      updatedAt: Date.now(),
    }
    if (!next.track) next.playing = false
    sessions.set(channelId, next)
    // keep the map from growing forever
    if (sessions.size > 500) {
      const oldest = [...sessions.entries()].sort((a, b) => a[1].updatedAt - b[1].updatedAt)[0]
      if (oldest) sessions.delete(oldest[0])
    }
    return NextResponse.json({ session: next })
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "session update failed" },
      { status: 500 },
    )
  }
}
