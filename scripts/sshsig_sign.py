#!/usr/bin/env python3
"""Minimal `ssh-keygen -Y sign` replacement (SSHSIG protocol, RFC draft).

The sandbox image lost the openssh client, but git's SSH signing
(gpg.format=ssh) shells out to `ssh-keygen -Y sign -f <key> -n <ns> <file>`.
This implements the exact wire format with the `cryptography` package:

  signature blob = MAGIC "SSHSIG" | u32 version=1 | string publickey
                   | string namespace | string reserved | string hash_alg
                   | string signature
  signed message = MAGIC | version | namespace | reserved | hash_alg
                   | SHA512(payload)        (length-prefixed as a string)

Only ed25519 / sha512 is implemented — that is what the signing key uses.
"""
import base64
import hashlib
import sys
from pathlib import Path

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import load_ssh_private_key

MAGIC = b"SSHSIG"
HASH_ALG = b"sha512"


def ssh_string(payload: bytes) -> bytes:
    return len(payload).to_bytes(4, "big") + payload


def load_private_key(path: str) -> Ed25519PrivateKey:
    data = Path(path).read_bytes()
    key = load_ssh_private_key(data, password=None)
    if not isinstance(key, Ed25519PrivateKey):
        raise SystemExit(f"unsupported key type at {path}: only ed25519")
    return key


def public_key_blob(key: Ed25519PrivateKey) -> bytes:
    pub = key.public_key().public_bytes_raw()
    return ssh_string(b"ssh-ed25519") + ssh_string(pub)


def sign(key: Ed25519PrivateKey, namespace: bytes, payload: bytes) -> bytes:
    h = hashlib.sha512(payload).digest()
    # the to-be-signed data: MAGIC || namespace || reserved || hash_algo ||
    # H(content) — NO version field (version lives only in the outer blob;
    # mirrors OpenSSH sshsig.c / the sshsig reference implementation)
    signed = (
        MAGIC
        + ssh_string(namespace)
        + ssh_string(b"")
        + ssh_string(HASH_ALG)
        + ssh_string(h)
    )
    raw_sig = key.sign(signed)
    signature_field = ssh_string(b"ssh-ed25519") + ssh_string(raw_sig)
    return (
        MAGIC
        + (1).to_bytes(4, "big")
        + ssh_string(public_key_blob(key))
        + ssh_string(namespace)
        + ssh_string(b"")
        + ssh_string(HASH_ALG)
        + ssh_string(signature_field)
    )


def armored(blob: bytes) -> str:
    b64 = base64.b64encode(blob).decode("ascii")
    lines = [b64[i : i + 76] for i in range(0, len(b64), 76)]
    return "-----BEGIN SSH SIGNATURE-----\n" + "\n".join(lines) + "\n-----END SSH SIGNATURE-----\n"


def main(argv: list[str]) -> int:
    # parse the subset git uses: -Y sign -f <key> -n <namespace> [--] [file]
    if "-Y" not in argv or "sign" not in argv:
        raise SystemExit("only `ssh-keygen -Y sign` is implemented")
    keyfile = None
    namespace = None
    payload_file = None
    expect_flag = None
    for arg in argv:
        if expect_flag == "f":
            keyfile = arg
            expect_flag = None
        elif expect_flag == "n":
            namespace = arg
            expect_flag = None
        elif arg == "-f":
            expect_flag = "f"
        elif arg == "-n":
            expect_flag = "n"
        elif arg in ("sign", "-Y", "-q", "--"):
            continue
        elif arg.startswith("-"):
            continue
        else:
            payload_file = arg

    if not keyfile or namespace is None:
        raise SystemExit("usage: sshsig_sign.py -Y sign -f <key> -n <ns> [file]")

    key = load_private_key(keyfile)
    if payload_file:
        payload = Path(payload_file).read_bytes()
    else:
        payload = sys.stdin.buffer.read()

    armor_text = armored(sign(key, namespace.encode(), payload))
    if payload_file:
        # this git's sign_buffer_ssh reads the signature back from
        # <payload>.sig instead of capturing stdout (upstream ssh-keygen
        # prints it there) — write both
        Path(payload_file + ".sig").write_text(armor_text)
    sys.stdout.write(armor_text)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
