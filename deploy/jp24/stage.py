#!/usr/bin/env python3
"""JP-24 staging for HA: build the candidate files and the resealed manifest for the formal root N.

Reads N (never writes it), reads the PR checkout, writes only into a new --out directory:
  out/files/<relative path>         candidate bytes, laid out like N
  out/files/deploy/vm-runtime-manifest.json   N's manifest with only the JP-24 rows changed/added
  out/SHA256SUMS                    shasum -a 256 -c list, run from N after the swap
  out/plan.json                     before/after SHA per file, manifest SHA before/after, new pin value

N's run-drive-receive-tick.py carries the mac-mini host-identity overlay (not in Git). The candidate
is the PR's tick with that same overlay re-applied: overlay = diff(release 7a05d9d2 tick -> N tick),
applied with /usr/bin/patch, then checked hunk-for-hunk.

Stops (exit 2, nothing written) when N has drifted from the state this PR was staged against.
"""
import sys
sys.dont_write_bytecode = True
import argparse, difflib, hashlib, json, os, subprocess, tempfile
from pathlib import Path

RELEASE_BASE = '7a05d9d2'
TICK = 'podcast/tools/run-drive-receive-tick.py'
MANIFEST = 'deploy/vm-runtime-manifest.json'
# N as observed read-only on 2026-12-09 10:20 (Asia/Taipei); manifest pin matched it.
N_MANIFEST_BEFORE = '6b62908bb2c0650fc27601ee139f4b6b34b44f8fb5732bbb2ab08d8419de1209'
PARTS = {
    'A': {  # drive-receive / discover: Drive API reader by default
        TICK: 'fae9adddf09ef953c623b5ba7e2f2753c403380447564af869fdc93d8b74e6a7',
        'podcast/tools/discover-drive-deliveries.py': '55a8c495da715c3df2cdf109566470a4004ff6c79b26273c12bdbd58e4543b38',
        'podcast/tools/lib/drive-api-reader.py': None,
        'podcast/tools/lib/drive_api_uploader.py': None,
    },
    'B': {  # Wednesday industry map: local producer reader; SSH defaults off
        'podcast/tools/prepare-industry-map.mjs': '2dfe3c5ea71378f4402f28d9da9255d6fbf7ec32be61fd2220ac636cff25754c',
        'podcast/tools/lib/industry-map-recording.mjs': '87cca18d44ea2d5b001e891142601ce476f80c7c0492fba73b37162bc485b660',
        'podcast/tools/lib/official-vm-transport.mjs': 'aaf723307070b2eefa162e38e93a1143dfa7ce545b543f4be1df55c1d044c78b',
        'podcast/tools/lib/market-fetch.mjs': '1fe348008183cdb5a146768480bc5809e88524974690e8c87f12ee4caed697ae',
        'podcast/tools/collect-candidate-financials.mjs': '7f5be18c51ea5868ec4f22ee20d660696edf2b65aa7fe956f363c60f6cf806e2',
        'podcast/tools/lib/imap-producer-reader.mjs': None,
    },
}


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


class Stop(Exception):
    pass


def regular(path):
    if path.is_symlink() or any(p.is_symlink() for p in path.parents) or not path.is_file():
        raise Stop('NOT_A_REGULAR_FILE ' + str(path))
    return path.read_bytes()


def hunks(old, new):
    """Changed lines only (no positions), so the same overlay can be compared on another base."""
    out = []
    for line in difflib.unified_diff(old.decode().splitlines(), new.decode().splitlines(), lineterm='', n=0):
        if line.startswith(('---', '+++', '@@')):
            continue
        out.append(line)
    return out


def overlay_tick(formal, source):
    release = subprocess.run(['git', '-C', str(source), 'show', f'{RELEASE_BASE}:{TICK}'], capture_output=True, check=True).stdout
    formal_tick = regular(formal / TICK)
    mine = regular(source / TICK)
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        (tmp / 'release.py').write_bytes(release); (tmp / 'formal.py').write_bytes(formal_tick)
        (tmp / 'candidate.py').write_bytes(mine)
        diff = subprocess.run(['diff', '-u', 'release.py', 'formal.py'], cwd=tmp, capture_output=True)
        if diff.returncode not in (0, 1):
            raise Stop('OVERLAY_DIFF_FAILED')
        (tmp / 'overlay.patch').write_bytes(diff.stdout)
        applied = subprocess.run(['/usr/bin/patch', '-s', '--no-backup-if-mismatch', 'candidate.py', 'overlay.patch'],
                                 cwd=tmp, capture_output=True)
        if applied.returncode != 0 or list(tmp.glob('*.rej')):
            raise Stop('OVERLAY_DOES_NOT_APPLY')
        candidate = (tmp / 'candidate.py').read_bytes()
    if hunks(release, formal_tick) != hunks(mine, candidate):
        raise Stop('OVERLAY_HUNKS_DIFFER')
    if hunks(release, mine) != hunks(formal_tick, candidate):
        raise Stop('PR_HUNKS_DIFFER_ON_FORMAL')
    return candidate, diff.stdout


def stage(formal, source, out, parts):
    formal, source, out = formal.resolve(), source.resolve(), out.resolve()
    if out.is_relative_to(formal) or formal.is_relative_to(out):
        raise Stop('OUT_MUST_BE_OUTSIDE_FORMAL_ROOT')
    if out.exists():
        raise Stop('OUT_EXISTS')
    manifest_raw = regular(formal / MANIFEST)
    if sha(manifest_raw) != N_MANIFEST_BEFORE:
        raise Stop('FORMAL_MANIFEST_DRIFT ' + sha(manifest_raw))
    manifest = json.loads(manifest_raw)
    rows = {row['path']: row for row in manifest['files']}
    selected = {}
    for part in parts:
        selected.update(PARTS[part])
    plan = {'schema': 'jp24-stage/v1', 'parts': parts, 'formal_root': str(formal), 'release_base': RELEASE_BASE,
            'source_head': subprocess.run(['git', '-C', str(source), 'rev-parse', 'HEAD'], capture_output=True, text=True, check=True).stdout.strip(),
            'files': []}
    candidates = {}
    for rel, before in selected.items():
        present = (formal / rel).exists() or (formal / rel).is_symlink()
        if before is None:
            if present or rel in rows:
                raise Stop('NEW_FILE_ALREADY_PRESENT ' + rel)
        else:
            current = sha(regular(formal / rel))
            if current != before or rows.get(rel, {}).get('sha256') != before:
                raise Stop('FORMAL_FILE_DRIFT ' + rel)
        if rel == TICK:
            candidates[rel], overlay = overlay_tick(formal, source)
            plan['tick_overlay_sha256'] = sha(overlay)
        else:
            candidates[rel] = regular(source / rel)
        rows[rel] = {'path': rel, 'sha256': sha(candidates[rel])}
        plan['files'].append({'path': rel, 'before_sha256': before, 'after_sha256': rows[rel]['sha256']})
    manifest['files'] = [rows[key] for key in sorted(rows)]
    new_manifest = (json.dumps(manifest, indent=2, ensure_ascii=False) + '\n').encode()
    plan.update(manifest_before_sha256=N_MANIFEST_BEFORE, manifest_after_sha256=sha(new_manifest),
                manifest_rows_before=len(json.loads(manifest_raw)['files']), manifest_rows_after=len(manifest['files']),
                pin_line='PODCAST_VM_MANIFEST_SHA256=' + sha(new_manifest))
    out.mkdir(parents=True, mode=0o700)
    for rel, raw in [*candidates.items(), (MANIFEST, new_manifest)]:
        target = out / 'files' / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(raw)
        target.chmod(0o644)
    (out / 'SHA256SUMS').write_text(''.join(f'{sha(raw)}  {rel}\n' for rel, raw in sorted([*candidates.items(), (MANIFEST, new_manifest)])))
    (out / 'plan.json').write_text(json.dumps(plan, ensure_ascii=False, indent=2) + '\n')
    return plan


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--formal-root', type=Path, required=True)
    parser.add_argument('--source', type=Path, required=True, help='checkout of the JP-24 PR head (needs commit %s)' % RELEASE_BASE)
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--parts', default='A,B', help='A, B or A,B')
    args = parser.parse_args(argv)
    parts = [p for p in args.parts.split(',') if p]
    if not parts or any(p not in PARTS for p in parts) or len(set(parts)) != len(parts):
        parser.error('--parts must be A, B or A,B')
    try:
        plan = stage(args.formal_root, args.source, args.out, parts)
    except (Stop, subprocess.CalledProcessError) as error:
        print(json.dumps({'status': 'STOPPED', 'reason': str(error)}))
        return 2
    print(json.dumps({'status': 'STAGED', **{k: plan[k] for k in ('parts', 'source_head', 'manifest_before_sha256', 'manifest_after_sha256', 'pin_line')},
                      'files': plan['files']}, indent=2))
    return 0


if __name__ == '__main__':
    sys.exit(main())
