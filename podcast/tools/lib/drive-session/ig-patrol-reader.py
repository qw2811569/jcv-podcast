"""Optional publication originals appended to the existing read-only feed reader."""
import json
import time

IG_BINDING_PAYLOAD_LIMIT = 1024 * 1024
IG_BINDING_FILE_LIMIT = 512 * 1024
IG_BINDING_SECONDS = 3


def _collect_ig_publication_bindings(snapshot):
    # ROOT/base64/hashlib/re come from the existing metadata-checked reader.
    started = time.monotonic()
    root = ROOT.resolve(strict=True)
    paths, gaps, binding_files = [], [], []
    by_path = {row['path']: row for row in snapshot['files']}
    stopped, payload_used = False, 0

    def gap(relative, reason):
        gaps.append(relative + ':' + reason)

    def add(relative):
        nonlocal stopped, payload_used
        if stopped:
            return
        if len(paths) >= 800 or time.monotonic() - started >= IG_BINDING_SECONDS:
            gap(relative, 'count_or_time_budget'); stopped = True; return
        paths.append(relative)
        file = root / relative
        try:
            if any(p.is_symlink() for p in (file, *file.parents) if p == root or root in p.parents):
                gap(relative, 'symlink'); return
            size = file.stat().st_size
            if not file.is_file() or size > IG_BINDING_FILE_LIMIT:
                gap(relative, 'missing_or_file_capacity'); return
            with file.open('rb') as source:
                raw = source.read(IG_BINDING_FILE_LIMIT + 1)
            if len(raw) != size or time.monotonic() - started >= IG_BINDING_SECONDS:
                gap(relative, 'changed_or_time_budget'); return
            digest = hashlib.sha256(raw).hexdigest()
            if relative in by_path and by_path[relative]['sha256'] != digest:
                gap(relative, 'changed_after_research_collection'); return
            row = {'path': relative, 'bytes': len(raw), 'sha256': digest,
                'base64': base64.b64encode(raw).decode(), 'readback': {
                    'host': snapshot['identity']['instance/name'], 'project': snapshot['identity']['project/project-id'],
                    'path': str(file), 'sha256': digest, 'validation': 'formal-readonly-original-bytes; no external verification'}}
            cost = len(json.dumps(row, ensure_ascii=False).encode()) + len(json.dumps(relative).encode()) + 4
            if payload_used + cost > IG_BINDING_PAYLOAD_LIMIT - 8192:
                gap(relative, 'serialized_payload_capacity'); stopped = True; return
            payload_used += cost
            binding_files.append(row)
        except Exception as error:
            # A bad optional patrol original must never fail the established feed.
            gap(relative, 'read_error_' + type(error).__name__)

    try:
        for directory in sorted(root.iterdir()):
            if stopped:
                break
            if not re.fullmatch(r'ep[1-9]\d*', directory.name):
                continue
            try:
                if directory.is_symlink():
                    gap(directory.name, 'symlink'); continue
                if not directory.is_dir():
                    continue
                if (directory / 'published-calls.json').exists():
                    add(directory.name + '/published-calls.json')
                confirmations = directory / 'publication-confirmations'
                if confirmations.is_symlink():
                    gap(directory.name + '/publication-confirmations', 'symlink'); continue
                if confirmations.is_dir():
                    for file in sorted(confirmations.glob('*.json')):
                        add(str(file.relative_to(root)))
            except Exception as error:
                gap(directory.name, 'directory_read_error_' + type(error).__name__)
        add('tools/biaotai-history.json')
    except Exception as error:
        gap('publication-bindings', 'enumeration_error_' + type(error).__name__)
    binding = {'schema': 'ig-publication-bindings/v1', 'paths': paths, 'files': binding_files,
               'gaps': gaps, 'complete': not gaps, 'limits': {
                   'payload_bytes': IG_BINDING_PAYLOAD_LIMIT, 'file_bytes': IG_BINDING_FILE_LIMIT, 'seconds': IG_BINDING_SECONDS}}
    # Cap the exact serialized add-on, including per-file gaps and metrics.
    while len(json.dumps(binding, ensure_ascii=False).encode()) > IG_BINDING_PAYLOAD_LIMIT - 256 and binding_files:
        removed = binding_files.pop()
        gap(removed['path'], 'serialized_payload_capacity')
        binding['complete'] = False
    binding['elapsed_seconds'] = round(time.monotonic() - started, 6)
    binding['serialized_bytes'] = 0
    for _ in range(4):
        size = len(json.dumps(binding, ensure_ascii=False).encode())
        if size == binding['serialized_bytes']:
            break
        binding['serialized_bytes'] = size
    if size > IG_BINDING_PAYLOAD_LIMIT:
        raise ValueError('IG_BINDING_SERIALIZED_CAPACITY')
    snapshot['ig_publication_bindings'] = binding
    return snapshot


def add_ig_publication_bindings(snapshot):
    try:
        return _collect_ig_publication_bindings(snapshot)
    except Exception as error:
        snapshot['ig_publication_bindings'] = {'schema': 'ig-publication-bindings/v1',
            'paths': [], 'files': [], 'gaps': ['optional_reader_error_' + type(error).__name__], 'complete': False}
        return snapshot
