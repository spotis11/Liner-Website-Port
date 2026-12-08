#!/usr/bin/env python3
"""
E2E: the email one-time-code gate (owner order 2026-12-08).

Boots the production standalone against a THROWAWAY sqlite copy and a mock
upstream (api.tryliner.fun is WAF-blocked from this sandbox), then drives:

  A. own-DB register  -> otpRequired (purpose=register) -> wrong code -> invalid
  B. wrong code x5    -> OTP_TOO_MANY_ATTEMPTS, challenge consumed
  C. own-DB login     -> otpRequired (purpose=login) -> verify(devCode) -> session
  D. resend cooldown  -> 429 OTP_COOLDOWN
  E. relay /v1/auth/login (mock upstream 200) -> otpRequired -> verify -> session
  F. relay /v1/auth/login (mock upstream 401) -> passes through UNGATED
  G. no-email body login (mock 200, no email in body) -> passes through UNGATED

Everything speaks to 127.0.0.1 only. OTP_DEV_ECHO=1 (local-only env) makes the
challenge carry devCode so the flow is testable without a Gmail app password.
"""
import json
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
import urllib.error
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = "/home/z/my-project"
PORT = 3444
MOCK_PORT = 3999
PASS, FAIL = [], []


def check(name, cond, detail=""):
    (PASS if cond else FAIL).append(name)
    print(("  ok " if cond else " FAIL ") + name + (f"  [{detail}]" if detail and not cond else ""))


class MockUpstream(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("content-length", 0) or 0))
        if self.path.startswith("/v1/auth/challenge"):
            self._json(200, {"challenge": "mock", "difficulty": 1})
            return
        if self.path.startswith("/v1/auth/login") or self.path.startswith("/v1/auth/register"):
            payload = json.loads(body or b"{}")
            email = payload.get("email")
            if email is None:
                self._json(200, {"accessToken": "up_noemail_token", "refreshToken": "up_rt",
                                 "user": {"id": "u2", "username": "noemail"}})
                return
            if payload.get("password") == "wrongpass123":
                self._json(401, {"message": "Invalid credentials", "code": "INVALID_CREDENTIALS"})
                return
            self._json(200, {"accessToken": "up_at_mock", "refreshToken": "up_rt_mock",
                             "accessTokenExpiresAt": "2027-01-07T00:00:00.000Z",
                             "user": {"id": "u1", "username": "e2euser", "email": email}})
            return
        self._json(404, {"message": "mock: not handled", "code": "MOCK_404"})

    def _json(self, status, obj):
        raw = json.dumps(obj).encode()
        self.send_response(status)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)


def api(method, path, payload=None):
    req = urllib.request.Request(
        f"http://127.0.0.1:{PORT}{path}",
        data=json.dumps(payload).encode() if payload is not None else None,
        headers={"content-type": "application/json"},
        method=method,
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as res:
            return res.status, json.loads(res.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read().decode() or "{}")
        except Exception:
            return e.code, {}


def main():
    tmp = tempfile.mkdtemp(prefix="otp-e2e-")
    shutil.copyfile(f"{ROOT}/db/custom.db", f"{tmp}/db.sqlite")
    mock = ThreadingHTTPServer(("127.0.0.1", MOCK_PORT), MockUpstream)
    threading.Thread(target=mock.serve_forever, daemon=True).start()

    env = dict(os.environ)
    env.update({
        "PORT": str(PORT),
        "HOSTNAME": "127.0.0.1",
        "NODE_ENV": "production",
        "DATABASE_URL": f"file:{tmp}/db.sqlite",
        "LINER_UPSTREAM_BASE": f"http://127.0.0.1:{MOCK_PORT}",
        "OTP_DEV_ECHO": "1",
        "OTP_VAULT_SECRET": "e2e-vault-secret-0123456789abcdef",
    })
    log = open(f"{tmp}/server.log", "w")
    proc = subprocess.Popen(
        ["node", f"{ROOT}/.next/standalone/server.js"],
        cwd=f"{ROOT}/.next/standalone", env=env, stdout=log, stderr=log,
        preexec_fn=os.setsid,
    )
    try:
        ready = False
        for _ in range(60):
            try:
                status, _ = api("GET", "/api/health")
                ready = status == 200
                if ready:
                    break
            except Exception:
                pass
            time.sleep(1)
        check("server boots + /api/health", ready)

        email = f"otp-e2e-{int(time.time())}@testliner.fun"

        # A. own-DB register -> gate
        st, reg = api("POST", "/api/auth/register", {
            "email": email, "password": "e2epassword123",
            "username": f"otpe2e{int(time.time()) % 100000}", "displayName": "OTP E2E",
        })
        check("register answers otpRequired", st == 200 and reg.get("otpRequired") is True, json.dumps(reg)[:200])
        check("register purpose=register", reg.get("purpose") == "register")
        check("register masks email", "*" in reg.get("maskedEmail", "") and email not in json.dumps(reg))
        check("register has NO session keys", "accessToken" not in reg)
        challenge_id = reg.get("challengeId", "")
        dev_code = reg.get("devCode", "")

        # A2. wrong code
        st, bad = api("POST", "/api/auth/otp/verify", {"challengeId": challenge_id, "code": "000000"})
        check("wrong code -> OTP_INVALID", st == 400 and bad.get("code") == "OTP_INVALID", json.dumps(bad)[:160])

        # D. resend cooldown
        st, cd = api("POST", "/api/auth/otp/resend", {"challengeId": challenge_id})
        check("resend inside cooldown -> 429 OTP_COOLDOWN", st == 429 and cd.get("code") == "OTP_COOLDOWN", json.dumps(cd)[:160])

        # B. five wrong codes kill the challenge (one attempt already burned
        # in A2 — so 5 more requests: the 4th kills it, the 5th sees it dead)
        codes = []
        for _ in range(5):
            st, last = api("POST", "/api/auth/otp/verify", {"challengeId": challenge_id, "code": "000001"})
            codes.append(last.get("code"))
        check("5 wrong codes -> OTP_TOO_MANY_ATTEMPTS", "OTP_TOO_MANY_ATTEMPTS" in codes, str(codes))
        st, dead = api("POST", "/api/auth/otp/verify", {"challengeId": challenge_id, "code": dev_code})
        check("consumed challenge rejects even the real code", st == 404 and dead.get("code") == "OTP_NOT_FOUND", json.dumps(dead)[:160])

        # C. own-DB login -> gate -> verify releases the session
        st, login = api("POST", "/api/auth/login", {"email": email, "password": "e2epassword123"})
        check("own-DB login answers otpRequired", st == 200 and login.get("otpRequired") is True, json.dumps(login)[:200])
        lid = login.get("challengeId", "")
        lcode = login.get("devCode", "")
        st, verified = api("POST", "/api/auth/otp/verify", {"challengeId": lid, "code": lcode})
        check("verify releases the vaulted session", st == 200 and isinstance(verified.get("accessToken"), str) and verified.get("accessToken", "").startswith("at_"), json.dumps(verified)[:200])
        check("vaulted user matches", (verified.get("user") or {}).get("email") == email)
        st, again = api("POST", "/api/auth/otp/verify", {"challengeId": lid, "code": lcode})
        check("code is single-use", st == 404, json.dumps(again)[:120])

        # E. relay /v1/auth/login (mock upstream) -> gate -> verify
        st, up = api("POST", "/v1/auth/login", {"email": "someone@example.com", "password": "goodpass123"})
        check("relay login (upstream 200) answers otpRequired", st == 200 and up.get("otpRequired") is True, json.dumps(up)[:200])
        uid = up.get("challengeId", "")
        ucode = up.get("devCode", "")
        st, uver = api("POST", "/v1-otp-verify-placeholder", {})  # never used; kept for clarity
        st, uver = api("POST", "/api/auth/otp/verify", {"challengeId": uid, "code": ucode})
        check("verify releases upstream session verbatim", st == 200 and uver.get("accessToken") == "up_at_mock" and (uver.get("user") or {}).get("email") == "someone@example.com", json.dumps(uver)[:200])

        # F. upstream 401 passes through ungated
        st, denied = api("POST", "/v1/auth/login", {"email": "someone@example.com", "password": "wrongpass123"})
        check("upstream 401 passes through untouched", st == 401 and denied.get("code") == "INVALID_CREDENTIALS" and "otpRequired" not in denied, json.dumps(denied)[:160])

        # G. no-email body passes through ungated
        st, noemail = api("POST", "/v1/auth/login", {"user": "x"})
        check("no-email body passes through ungated", st == 200 and noemail.get("accessToken") == "up_noemail_token", json.dumps(noemail)[:160])

        print(f"\n{len(PASS)} passed, {len(FAIL)} failed")
        if FAIL:
            print("FAILED:", ", ".join(FAIL))
            return 1
        return 0
    finally:
        mock.shutdown()
        os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
        log.close()
        time.sleep(0.5)
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
