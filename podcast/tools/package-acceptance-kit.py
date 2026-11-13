#!/usr/bin/env python3
"""Export a versioned offline acceptance kit from committed bytes; never upload."""
import argparse
import hashlib
import io
import json
from pathlib import Path
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parents[2]
VERSION = '1.0.0'
BASE = 'podcast/app-tools/acceptance-kit/'
SOURCES = {
    'acceptance-kit-v1.0.0.mjs': BASE + 'acceptance-kit-v1.0.0.mjs',
    'fixed-units-stdin.py': BASE + 'fixed-units-stdin.py',
    'checks.json': BASE + 'checks.json',
    'README.md': BASE + 'README.md',
    'lib/cowork-style.mjs': 'podcast/tools/lib/cowork-style.mjs',
    'lib/public-style-rules.mjs': 'podcast/tools/lib/public-style-rules.mjs',
    'check-fixed-units-v1.0.1.py': 'podcast/app-tools/check-fixed-units/check-fixed-units-v1.0.1.py',
    'episode-types.json': 'podcast/tools/episode-types.json',
    'samples/ep70-r4/broadcast-script.md': 'podcast/tools/fixtures/fixed-units/ep70-r4.md',
    'samples/provenance.json': 'podcast/tools/fixtures/fixed-units/provenance.json',
}


def encode(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()


def package(out):
    commit = subprocess.check_output(['git', '-C', str(ROOT), 'rev-parse', 'HEAD'], text=True).strip()
    def source(relative):
        raw = subprocess.check_output(['git', '-C', str(ROOT), 'show', commit + ':' + relative])
        if (ROOT / relative).is_symlink() or (ROOT / relative).read_bytes() != raw:
            raise ValueError('UNCOMMITTED_TOOL_SOURCE: ' + relative)
        return raw
    blobs = {name: source(relative) for name, relative in SOURCES.items()}
    relative = 'podcast/tools/check-cowork-staged.mjs'
    raw = source(relative)
    # Exact textual extraction avoids importing canonical gates and their runtime dependencies.
    start = raw.index(b'export function checkTitleAndDescriptionOutput(')
    end = raw.index(b'\n}\n', start) + 3
    blobs['lib/title-output.mjs'] = raw[start:end]
    # Only the script is a real EP70 r4 original; supporting documents are synthetic.
    blobs['samples/ep70-r4/title-and-description.md'] = '# 推薦標題\nEP.70｜合成測試標題\n\n# 節目描述\n合成測試敘述；來源：離線 fixture，非 EP70 原交件。\n'.encode()
    blobs['samples/ep70-r4/candidate-review.md'] = '# 合成測試自審\n來源：既有 EP70 r4 script fixture；這不是 EP70 原自審。\n'.encode()
    blobs['samples/expected.json'] = encode({'episode':'ep70','revision':4,'slot':'fri',
        'real_script_sha256':'29ea560a961188ccc4e382ddd1947163ac8a9f57c9c454a3843ecdb96ed8a462',
        'fixed_units_missing':['大小事後來呢','每週台股大小事'], 'title_and_description':'PASS',
        'formal_checks':'NOT_RUN', 'supporting_files':'SYNTHETIC_NOT_EP70_ORIGINALS'})
    rows = [{'file_name': name, 'repo_path': SOURCES.get(name), 'bytes': len(value),
             'sha256': hashlib.sha256(value).hexdigest()} for name, value in sorted(blobs.items())]
    blobs['bundle-manifest.json'] = encode({'schema':'app-acceptance-kit-bundle/v1','version':VERSION,
        'source_commit':commit, 'files':rows, 'extractions':[{'file_name':'lib/title-output.mjs',
        'repo_path':relative, 'function':'checkTitleAndDescriptionOutput',
        'source_file_sha256':hashlib.sha256(raw).hexdigest(), 'byte_range':[start,end]}]})
    blobs['SHA256SUMS'] = ''.join(hashlib.sha256(value).hexdigest() + '  ' + name + '\n'
                                    for name, value in sorted(blobs.items())).encode()
    if any(p.is_symlink() for p in (out, *out.parents)):
        raise ValueError('OUTPUT_SYMLINK')
    out.mkdir(parents=True, exist_ok=False)
    for name, value in blobs.items():
        target = out / name
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open('xb') as stream:
            stream.write(value)
    archive = io.BytesIO()
    with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED) as bundle:
        for name, value in sorted(blobs.items()):
            info = zipfile.ZipInfo('tools/acceptance-kit/v' + VERSION + '/' + name, (2026,11,13,0,0,0))
            info.compress_type = zipfile.ZIP_DEFLATED
            bundle.writestr(info, value)
    zip_path = out.with_suffix('.zip')
    with zip_path.open('xb') as stream:
        stream.write(archive.getvalue())
    return {'status':'PACKAGED_LOCAL_ONLY','version':VERSION,'source_commit':commit,'out':str(out),
            'zip':str(zip_path),'bytes':len(archive.getvalue()),'sha256':hashlib.sha256(archive.getvalue()).hexdigest()}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, required=True)
    print(json.dumps(package(parser.parse_args().out.absolute()), ensure_ascii=False))
