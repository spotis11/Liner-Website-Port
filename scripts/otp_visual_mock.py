#!/usr/bin/env python3
"""
Visual-check harness for the OTP gate UI.

Boots a mock upstream (argon2id PoW challenge the browser can actually solve,
200 login answers) plus the production standalone on :3322 with a THROWAWAY
sqlite copy and OTP_DEV_ECHO=1 — then the browser drives /login for real:
fill the form, submit, the gate opens. Not for production use.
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
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = "/home/z/my-project"
PORT = 3322
MOCK_PORT = 3998


class MockUpstream(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("content-length", 0) or 0))
        if self.path.startswith("/v1/auth/challenge"):
            self._json(200, {
                "algorithm": "argon2id-v1",
                "mode": "off",
                "salt": "c2FsdHNhbHRzYWx0c2FsdA",  # base64url("saltsaltsaltsalt")
                "difficulty": 1,
            })
            return
        if self.path.startswith("/v1/auth/login") or self.path.startswith("/v1/auth/register"):
            payload = json.loads(body or b"{}")
            email = payload.get("email")
            self._json(200, {
                "accessToken": "up_at_mock",
                "refreshToken": "up_rt_mock",
                "accessTokenExpiresAt": "2027-01-07T00:00:00.000Z",
                "user": {
                    "id": "u1",
                    "username": (email or "user").split("@")[0],
                    "displayName": "Visual Check",
                    "email": email,
                },
            })
            return
        self._json(404, {"message": "mock: not handled", "code": "MOCK_404"})

    def _json(self, status, obj):
        raw = json.dumps(obj).encode()
        self.send_response(status)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)


def main():
    tmp = tempfile.mkdtemp(prefix="otp-visual-")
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
    })
    log = open(f"{tmp}/server.log", "w")
    proc = subprocess.Popen(
        ["node", f"{ROOT}/.next/standalone/server.js"],
        cwd=f"{ROOT}/.next/standalone", env=env, stdout=log, stderr=log,
        preexec_fn=os.setsid,
    )
    print(f"visual harness up: http://127.0.0.1:{PORT}/login  (pid {proc.pid})")
    print(f"db copy: {tmp}/db.sqlite   log: {tmp}/server.log")
    try:
        while True:
            time.sleep(3600)
    except KeyboardInterrupt:
        pass
    finally:
        mock.shutdown()
        os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
        log.close()


if __name__ == "__main__":
    sys.exit(main())
