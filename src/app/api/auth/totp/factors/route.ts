import { NextRequest, NextResponse } from "next/server";
import { authenticateAdmin, issueAdminCookie } from "@/lib/adminGate";
import { MODERATION_ADMIN_USERNAME } from "@/lib/moderation";
import { db, scheduleDbMirror } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Owner-only management for the Google Authenticator factors.
 *
 * Every factor row is one shared secret (`subject` = account:<id> or
 * upstream:<id>) and TotpAlias binds emails/usernames to it. The owner can
 * list them and delete one when a device is lost or an entry should be reset.
 *
 * Auth is the same admin gate the moderation API uses: a live owner token,
 * the admin/session cookie, or the ADMIN_GATE_SECRET as a possession proof
 * (header `x-admin-proof` or `?proof=`).
 */
async function authorize(req: NextRequest) {
  const accessToken =
    (req.headers.get("authorization") ?? "").match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? "";
  const proof =
    req.headers.get("x-admin-proof") ?? new URL(req.url).searchParams.get("proof");
  return authenticateAdmin(accessToken, req, proof);
}

function unauthorized(status: number) {
  return NextResponse.json(
    {
      error:
        status === 403
          ? "Only the site owner can manage authenticator factors."
          : "Not authorized. Sign in as the owner or pass the admin gate secret.",
      code: status === 403 ? "NOT_OWNER" : "UNAUTHORIZED",
    },
    { status },
  );
}

/** GET /api/auth/totp/factors - list every factor (never the secret). */
export async function GET(req: NextRequest) {
  const auth = await authorize(req);
  if (!auth.ok) return unauthorized(auth.status);
  const [factors, aliases] = await Promise.all([
    db.totpFactor.findMany({ orderBy: { createdAt: "asc" } }),
    db.totpAlias.findMany({ orderBy: { alias: "asc" } }),
  ]);
  const bySubject = new Map<string, string[]>();
  for (const row of aliases) {
    const list = bySubject.get(row.subject) ?? [];
    list.push(row.alias);
    bySubject.set(row.subject, list);
  }
  const subjects = new Set(factors.map((f) => f.subject));
  const res = NextResponse.json({
    factors: factors.map((f) => ({
      subject: f.subject,
      enabled: Boolean(f.enabledAt),
      aliases: bySubject.get(f.subject) ?? [],
      createdAt: f.createdAt,
      enabledAt: f.enabledAt,
      lastStep: f.lastStep,
    })),
    orphanAliases: aliases.filter((a) => !subjects.has(a.subject)).map((a) => a.alias),
  });
  return issueAdminCookie(res, MODERATION_ADMIN_USERNAME);
}

/** DELETE /api/auth/totp/factors?subject=... - remove a factor and its aliases. */
export async function DELETE(req: NextRequest) {
  const auth = await authorize(req);
  if (!auth.ok) return unauthorized(auth.status);
  const subject = (new URL(req.url).searchParams.get("subject") ?? "").trim();
  if (!subject) {
    return NextResponse.json(
      { error: "Pass ?subject=account:<id> or upstream:<id>.", code: "SUBJECT_REQUIRED" },
      { status: 400 },
    );
  }
  const deletedFactor = await db.totpFactor.deleteMany({ where: { subject } });
  const deletedAliases = await db.totpAlias.deleteMany({ where: { subject } });
  if (deletedFactor.count || deletedAliases.count) scheduleDbMirror();
  const res = NextResponse.json({
    ok: true,
    subject,
    deletedFactors: deletedFactor.count,
    deletedAliases: deletedAliases.count,
  });
  return issueAdminCookie(res, MODERATION_ADMIN_USERNAME);
}
