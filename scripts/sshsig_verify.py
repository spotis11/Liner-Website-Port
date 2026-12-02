#!/usr/bin/env python3
"""Verify SSHSIG commit signatures locally (GitHub-compatible semantics)."""
import subprocess, base64, struct, sys
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
from cryptography.exceptions import InvalidSignature

def readstr(b, o):
    (n,) = struct.unpack('>I', b[o:o+4]); return b[o+4:o+4+n], o+4+n

def parse_sig(sig_bytes):
    assert sig_bytes[:6] == b'SSHSIG', 'bad magic'
    off = 6
    (ver,) = struct.unpack('>I', sig_bytes[off:off+4]); off += 4
    pk, off = readstr(sig_bytes, off)
    ns, off = readstr(sig_bytes, off)
    res, off = readstr(sig_bytes, off)
    ha, off = readstr(sig_bytes, off)
    h_sig, off = readstr(sig_bytes, off)
    return pk, ns, res, ha, h_sig

def ssh_string(payload: bytes) -> bytes:
    return len(payload).to_bytes(4, 'big') + payload

def sshsig_verify(payload: bytes, sig_blob: bytes, namespace=b'git') -> bool:
    pk, ns, res, ha, h_sig = parse_sig(sig_blob)
    if ns != namespace:
        raise ValueError(f'namespace {ns!r} != {namespace!r}')
    import hashlib
    if ha != b'sha512':
        raise ValueError(f'hash alg {ha!r} not sha512')
    H = hashlib.sha512(payload).digest()
    # signed_data = MAGIC + string(ns) + string(reserved) + string(hashalg) + string(H)
    signed = b'SSHSIG' + ssh_string(ns) + ssh_string(res) + ssh_string(ha) + ssh_string(H)
    key_type, o2 = readstr(pk, 0)
    if key_type == b'ssh-ed25519':
        keybody, _ = readstr(pk, o2)     # 32-byte ed25519 public key body
        sig_alg, o5 = readstr(h_sig, 0)    # signature blob: string alg + string rawsig
        raw, _ = readstr(h_sig, o5)
        Ed25519PublicKey.from_public_bytes(keybody).verify(raw, signed)
        return True
    else:
        raise ValueError(f'unsupported key type {key_type!r}')

def commit_payload(raw: bytes) -> bytes:
    """Commit object with gpgsig header removed (what SSHSIG signs)."""
    out = []
    skipping = False
    for line in raw.split(b'\n'):
        if line.startswith(b'gpgsig '):
            skipping = True
            continue
        if skipping:
            if line.startswith(b' '):
                continue
            skipping = False
        out.append(line)
    return b'\n'.join(out)

def extract_sig(raw: bytes):
    lines = []
    ing = False
    for line in raw.split(b'\n'):
        if line.startswith(b'gpgsig '):
            ing = True
            lines.append(line[7:])
        elif ing:
            if line.startswith(b' '):
                lines.append(line[1:])
            else:
                break
    if not lines:
        return None
    b64 = b''.join(lines)
    b64 = b64.replace(b'-----BEGIN SSH SIGNATURE-----', b'').replace(b'-----END SSH SIGNATURE-----', b'').strip()
    return base64.b64decode(b64)

def main(rev_range):
    fmt = '%H|%T|%P|%an|%ae|%ad|%cn|%ce|%cd|%s'
    log = subprocess.run(['git', 'log', '--format=' + fmt, rev_range], capture_output=True, cwd='/home/z/my-project')
    for line in log.stdout.decode().splitlines():
        parts = line.split('|')
        sha = parts[0]
        raw = subprocess.run(['git', 'cat-file', 'commit', sha], capture_output=True, cwd='/home/z/my-project').stdout
        sig = extract_sig(raw)
        if sig is None:
            print(sha[:8], 'UNSIGNED')
            continue
        try:
            ok = sshsig_verify(commit_payload(raw), sig)
            print(sha[:8], 'VALID' if ok else 'INVALID')
        except Exception as e:
            print(sha[:8], 'INVALID', type(e).__name__, str(e)[:60])

if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'main')
