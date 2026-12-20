import { NextResponse } from "next/server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/activity/token - public client id for the Embedded App SDK. */
export async function GET() {
  return NextResponse.json({
    clientId: process.env.DISCORD_CLIENT_ID || "",
    activity: true,
  })
}

/**
 * POST /api/activity/token - exchange the Activity OAuth code for a token.
 * The code comes from sdk.commands.authorize() inside the Activity iframe.
 * Body: { code }
 */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null)
    const code = String(body?.code ?? "")
    if (!code) {
      return NextResponse.json({ error: "missing code" }, { status: 400 })
    }
    const clientId = process.env.DISCORD_CLIENT_ID || ""
    const clientSecret = process.env.DISCORD_CLIENT_SECRET || ""
    if (!clientId || !clientSecret) {
      return NextResponse.json({ error: "discord app not configured" }, { status: 500 })
    }
    const r = await fetch("https://discord.com/api/oauth2/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "authorization_code",
        code,
      }),
    })
    const j = await r.json().catch(() => null)
    if (!r.ok || !j?.access_token) {
      return NextResponse.json(
        { error: j?.error_description || j?.error || `token HTTP ${r.status}` },
        { status: 502 },
      )
    }
    return NextResponse.json({ access_token: j.access_token })
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "token exchange failed" },
      { status: 500 },
    )
  }
}
