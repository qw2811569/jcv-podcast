"""Appended to the existing formal-reader script; bounded publication originals only."""


def add_ig_publication_bindings(snapshot):
    # ROOT/IDENTITY/imports come from the existing, metadata-checked formal reader.
    # This helper only reads; it is transmitted with that reader, never installed remotely.
    root = ROOT.resolve(strict=True)
    paths, gaps, binding_files = [], [], []
    by_path = {row['path']: row for row in snapshot['files']}
    total = 0

    def add(relative):
        nonlocal total
        paths.append(relative)
        file = root / relative
        if any(p.is_symlink() for p in (file, *file.parents) if p == root or root in p.parents):
            gaps.append(relative + ':symlink'); return
        if not file.is_file() or file.stat().st_size > 4 * 1024 * 1024:
            gaps.append(relative + ':missing_or_capacity'); return
        raw = file.read_bytes()
        total += len(raw)
        if total > 24 * 1024 * 1024 or len(paths) > 800:
            gaps.append(relative + ':total_capacity'); return
        digest = hashlib.sha256(raw).hexdigest()
        if file.read_bytes() != raw:
            raise ValueError('IG_BINDING_CHANGED_DURING_READ')
        if relative in by_path:
            if by_path[relative]['sha256'] != digest:
                raise ValueError('IG_BINDING_CHANGED_AFTER_RESEARCH_COLLECTION')
        row = {'path': relative, 'bytes': len(raw), 'sha256': digest,
               'base64': base64.b64encode(raw).decode(),
               'readback': {'host': snapshot['identity']['instance/name'],
                            'project': snapshot['identity']['project/project-id'],
                            'path': str(file), 'sha256': digest,
                            'validation': 'formal-readonly-original-bytes; no external verification'}}
        binding_files.append(row)

    for directory in sorted(root.iterdir()):
        if not re.fullmatch(r'ep[1-9]\d*', directory.name):
            continue
        if directory.is_symlink():
            gaps.append(directory.name + ':symlink'); continue
        if not directory.is_dir():
            continue
        if (directory / 'published-calls.json').exists():
            add(directory.name + '/published-calls.json')
        confirmations = directory / 'publication-confirmations'
        if confirmations.is_symlink():
            gaps.append(directory.name + '/publication-confirmations:symlink'); continue
        if confirmations.is_dir():
            for file in sorted(confirmations.glob('*.json')):
                add(str(file.relative_to(root)))
    add('tools/biaotai-history.json')
    snapshot['ig_publication_bindings'] = {'schema': 'ig-publication-bindings/v1',
                                          'paths': paths, 'files': binding_files,
                                          'gaps': gaps, 'complete': not gaps}
    return snapshot
