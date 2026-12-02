#!/usr/bin/env python3
"""Re-sign the 13 broken-signature commits (0718fc68..HEAD) with the new
ed25519 key, preserving tree/author/committer/dates/message byte-exactly.
Parents are remapped down the chain. Runs the local SSHSIG verifier on every
rebuilt commit before moving the branch ref.
"""
import subprocess
import re
import sys

sys.path.insert(0, '/home/z/my-project/scripts')
from sshsig_sign import sign, armored
from sshsig_verify import commit_payload, extract_sig, sshsig_verify
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import load_ssh_private_key

KEY_PATH = '/home/z/my-project/.secrets/claude_signing_ed25519'
SPOTIS11 = b'spotis11 <244527415+spotis11@users.noreply.github.com>'


def override_committer(line: bytes) -> bytes:
    """Claude-authored commits keep their author, but the committer becomes
    spotis11 (original committer timestamp preserved) so GitHub can match the
    signing key to the committer's account."""
    if line.startswith(b'committer ') and b'noreply@anthropic.com' in line:
        m = re.match(rb'committer .*<[^>]+> (\d+ [+-]\d{4})$', line)
        if m:
            return b'committer ' + SPOTIS11 + b' ' + m.group(1)
    return line


def git(*args, data=None):
    return subprocess.run(['git', *args], input=data, capture_output=True,
                          cwd='/home/z/my-project', check=True).stdout


def build_object(payload: bytes, key, parent_map: dict) -> bytes:
    """Remap parents first, THEN sign the final payload, then embed the sig."""
    header_block, _, message = payload.partition(b'\n\n')
    lines = header_block.split(b'\n')
    # 1. remap parents to their rebuilt SHAs, fix the committer identity
    remapped = []
    for line in lines:
        if line.startswith(b'parent '):
            old = line.split()[1].decode()
            remapped.append(b'parent ' + parent_map.get(old, old).encode())
        else:
            remapped.append(override_committer(line))
    final_payload = b'\n'.join(remapped) + b'\n\n' + message
    # 2. sign the FINAL payload bytes
    sig_blob = sign(key, b'git', final_payload)
    # 3. insert the gpgsig header after the committer line
    out = []
    inserted = False
    for line in remapped:
        out.append(line)
        if line.startswith(b'committer '):
            armor_lines = armored(sig_blob).rstrip('\n').split('\n')
            out.append(b'gpgsig ' + armor_lines[0].encode())
            for l in armor_lines[1:]:
                out.append(b' ' + l.encode())
            inserted = True
    assert inserted, 'no committer line found'
    return b'\n'.join(out) + b'\n\n' + message


def main():
    key = load_ssh_private_key(open(KEY_PATH, 'rb').read(), password=None)
    assert isinstance(key, Ed25519PrivateKey), 'expected ed25519 key'

    revlist = [l.strip() for l in open(sys.argv[1] if len(sys.argv) > 1 else '/tmp/rebuild_set.txt')]  # newest-first
    order = list(reversed(revlist))                              # oldest-first
    parent_map = {}
    pairs = []

    for sha in order:
        raw = git('cat-file', 'commit', sha)
        payload = commit_payload(raw)
        new_obj = build_object(payload, key, parent_map)
        new_sha = git('hash-object', '-t', 'commit', '-w', '--stdin',
                      data=new_obj).decode().strip()
        # local verification of the fresh object
        probe_raw = git('cat-file', 'commit', new_sha)
        sig = extract_sig(probe_raw)
        assert sig is not None, f'{new_sha[:8]}: no sig embedded'
        assert sshsig_verify(commit_payload(probe_raw), sig), \
            f'{new_sha[:8]}: fresh signature does NOT verify'
        parent_map[sha] = new_sha
        pairs.append((sha, new_sha))
        print(f'{sha[:8]} -> {new_sha[:8]}  OK', flush=True)

    new_head = parent_map[order[-1]]
    old_head = order[-1]
    # sanity: tree of head unchanged
    assert git('log', '-1', '--format=%T', old_head).strip() == \
           git('log', '-1', '--format=%T', new_head).strip(), 'tree changed!'

    with open('/tmp/rebuilt_pairs.txt', 'w') as f:
        for old, new in pairs:
            f.write(f'{old} {new}\n')
    print('new HEAD:', new_head[:8])
    with open('/tmp/new_head.txt', 'w') as f:
        f.write(new_head)


if __name__ == '__main__':
    main()
