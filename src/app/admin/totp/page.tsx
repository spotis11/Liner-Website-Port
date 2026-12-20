"use client";

import { useCallback, useEffect, useState } from "react";

interface FactorRow {
  subject: string;
  enabled: boolean;
  aliases: string[];
  createdAt: string;
  enabledAt: string | null;
  lastStep: number | null;
}

/**
 * Owner-only authenticator manager.
 *
 * Lists every Google Authenticator factor (one shared secret per person) and
 * lets the owner delete one - e.g. after losing a device. The admin gate
 * accepts the owner session/admin cookie automatically; on hosts where the
 * upstream WAF blocks token checks, paste the ADMIN_GATE_SECRET to unlock.
 */
export default function AdminTotpPage() {
  const [factors, setFactors] = useState<FactorRow[]>([]);
  const [orphans, setOrphans] = useState<string[]>([]);
  const [proof, setProof] = useState("");
  const [needsProof, setNeedsProof] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (gateProof?: string) => {
    setBusy(true);
    setError("");
    try {
      const qs = gateProof ? `?proof=${encodeURIComponent(gateProof)}` : "";
      const res = await fetch(`/api/auth/totp/factors${qs}`, { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (res.status === 401 || res.status === 403) {
        setNeedsProof(true);
        setError(data?.error ?? "Not authorized.");
        return;
      }
      if (!res.ok) {
        setError(data?.error ?? `Request failed (${res.status}).`);
        return;
      }
      setNeedsProof(false);
      setFactors(Array.isArray(data?.factors) ? data.factors : []);
      setOrphans(Array.isArray(data?.orphanAliases) ? data.orphanAliases : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const remove = async (subject: string) => {
    if (!window.confirm(`Delete the authenticator factor ${subject}? The person will have to set it up again.`)) return;
    setBusy(true);
    setError("");
    try {
      const qs = new URLSearchParams({ subject });
      if (proof) qs.set("proof", proof);
      const res = await fetch(`/api/auth/totp/factors?${qs.toString()}`, { method: "DELETE" });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error ?? `Delete failed (${res.status}).`);
        if (res.status === 401 || res.status === 403) setNeedsProof(true);
        return;
      }
      await load(proof || undefined);
    } finally {
      setBusy(false);
    }
  };

  const fmt = (value: string | null) => (value ? new Date(value).toLocaleString() : "—");

  return (
    <main style={{ maxWidth: 760, margin: "40px auto", padding: "0 16px", fontFamily: "system-ui, sans-serif", color: "#e4e4e7" }}>
      <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 6 }}>Authenticator factors</h1>
      <p style={{ color: "#a1a1aa", fontSize: 13, marginBottom: 18 }}>
        One shared Google Authenticator secret per person. Aliases (email / username) let the same entry verify every device.
      </p>
      {needsProof && (
        <form
          onSubmit={(e) => { e.preventDefault(); void load(proof); }}
          style={{ display: "flex", gap: 8, marginBottom: 16 }}
        >
          <input
            type="password"
            value={proof}
            onChange={(e) => setProof(e.target.value)}
            placeholder="ADMIN_GATE_SECRET"
            aria-label="Admin gate secret"
            style={{ flex: 1, padding: "8px 10px", borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fff" }}
          />
          <button type="submit" disabled={busy || !proof} style={{ padding: "8px 14px", borderRadius: 8, background: "#894e40", color: "#fff", fontWeight: 600, border: 0, cursor: "pointer" }}>
            Unlock
          </button>
        </form>
      )}
      {error && <p style={{ color: "#f87171", fontSize: 13, marginBottom: 12 }}>{error}</p>}
      {busy && <p style={{ color: "#a1a1aa", fontSize: 13 }}>Loading…</p>}
      {!busy && factors.length === 0 && !needsProof && (
        <p style={{ color: "#a1a1aa", fontSize: 13 }}>No authenticator factors yet.</p>
      )}
      <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: 10 }}>
        {factors.map((f) => (
          <li key={f.subject} style={{ border: "1px solid #27272a", borderRadius: 12, padding: "12px 14px", background: "#09090b" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
              <strong style={{ fontSize: 13, wordBreak: "break-all" }}>{f.subject}</strong>
              <span style={{ fontSize: 10, padding: "2px 8px", borderRadius: 999, border: `1px solid ${f.enabled ? "#065f46" : "#52525b"}`, color: f.enabled ? "#34d399" : "#a1a1aa" }}>
                {f.enabled ? "ENABLED" : "PENDING"}
              </span>
            </div>
            <div style={{ fontSize: 11, color: "#a1a1aa", marginTop: 6 }}>
              aliases: {f.aliases.length ? f.aliases.join(", ") : "none"} · created {fmt(f.createdAt)} · enabled {fmt(f.enabledAt)}
            </div>
            <button
              type="button"
              onClick={() => void remove(f.subject)}
              disabled={busy}
              style={{ marginTop: 10, fontSize: 12, padding: "6px 12px", borderRadius: 8, border: "1px solid #7f1d1d", background: "#450a0a", color: "#fca5a5", cursor: "pointer" }}
            >
              Delete factor
            </button>
          </li>
        ))}
      </ul>
      {orphans.length > 0 && (
        <p style={{ fontSize: 11, color: "#a1a1aa", marginTop: 14 }}>
          Aliases without a factor (ignored at sign-in): {orphans.join(", ")}
        </p>
      )}
    </main>
  );
}
