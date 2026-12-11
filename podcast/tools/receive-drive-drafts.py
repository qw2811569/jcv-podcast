#!/usr/bin/env python3
"""Receive declared Drive IDs as immutable candidates; individual failures only warn."""
import sys
sys.dont_write_bytecode = True
import argparse, base64, datetime, hashlib, importlib.util, json, re
from pathlib import Path

NAMES = ('broadcast-script.md', 'title-and-description.md', 'candidate-review.md')


def unwrap(result):
    if result.get('isError'):
        raise RuntimeError('DRIVE_TOOL_ERROR')
    if isinstance(result.get('structuredContent'), dict):
        return result['structuredContent']
    for part in result.get('content', []):
        if part.get('type') == 'text':
            try:
                value = json.loads(part['text'])
                if isinstance(value, dict): return value
            except (ValueError, KeyError): pass
    raise RuntimeError('DRIVE_RESPONSE_NOT_STRUCTURED')


adapter_spec = importlib.util.spec_from_file_location('drive_native_adapter', Path(__file__).parent/'lib/drive-native-adapter.py')
native = importlib.util.module_from_spec(adapter_spec); adapter_spec.loader.exec_module(native)


class ReadonlyDrive:
    def __init__(self):
        source = Path(__file__).parent / 'lib/drive-session/readonly-apps-client.py'
        spec = importlib.util.spec_from_file_location('drive_readonly_client', source)
        module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
        self.client = module.AppServer()
        try:
            self.client.open()
            names = set()
            for server in self.client.inventory():
                if server.get('name') != 'codex_apps': continue
                values = server.get('tools', {})
                for tool in values.values() if isinstance(values, dict) else values:
                    if isinstance(tool, dict): names.add(tool.get('name'))
            if not {'google_drive.get_file_metadata', 'google_drive.fetch'}.issubset(names):
                raise RuntimeError('READONLY_TOOLS_UNAVAILABLE')
        except BaseException:
            self.client.close(); raise

    def tool(self, name, arguments):
        if name not in {'google_drive.get_file_metadata', 'google_drive.fetch', 'google_drive.list_folder'}:
            raise ValueError('READONLY_TOOL_ALLOWLIST')
        result = self.client.rpc('mcpServer/tool/call', {'threadId': self.client.thread_id,
            'server': 'codex_apps', 'tool': name, 'arguments': arguments}, timeout=60)
        return unwrap(result)

    def metadata(self, ident):
        return self.tool('google_drive.get_file_metadata', {'fileId': ident})

    def raw(self, meta):
        # EP67's already tested bounded legacy raw-fetch compatibility, never log returned URLs.
        if (meta.get('mime_type') or '').startswith('application/vnd.google-apps.'):
            raise ValueError('NATIVE_DOCUMENT_IS_NOT_ORIGINAL')
        value = self.tool('google_drive.fetch', {'url': meta['url'], 'download_raw_file': True, 'include_base64': True})
        if not isinstance(value.get('b64_string'), str):
            raise ValueError('RAW_BYTES_MISSING')
        raw = base64.b64decode(value['b64_string'], validate=True)
        if len(raw) > 4 * 1024 * 1024 or len(raw) != value.get('file_size_bytes'):
            raise ValueError('RAW_SIZE_MISMATCH_OR_LIMIT')
        return raw

    def listing(self, ident):
        value = self.tool('google_drive.list_folder', {'url': 'https://drive.google.com/drive/folders/' + ident, 'top_k': native.DEFAULT_PAGE_LIMIT})
        completeness = native.listing_completeness(value, native.DEFAULT_PAGE_LIMIT)
        return {**value, 'completeness': completeness}

    def close(self): return self.client.close()


def save_json(path, value):
    temporary = path.with_name(path.name + '.pending')
    if temporary.is_symlink() or path.is_symlink(): raise ValueError('OUTPUT_SYMLINK')
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')
    temporary.replace(path)


def receive(episode, ids, output_root, drive, revision_folder_id=None, check_names=True, dryrun=False, *, resume_target=None):
    if not re.fullmatch(r'ep[1-9]\d*', episode): raise ValueError('INVALID_EPISODE')
    if set(ids) - set(NAMES): raise ValueError('UNKNOWN_DRAFT_ROLE')
    declared = [value for value in ids.values() if value]
    if any(not isinstance(value, str) or not re.fullmatch(r'[A-Za-z0-9_-]+', value) for value in declared): raise ValueError('INVALID_FILE_ID')
    output_root = Path(output_root)
    if output_root.is_symlink() or any(p.is_symlink() for p in output_root.parents): raise ValueError('OUTPUT_SYMLINK')
    at = datetime.datetime.now(datetime.timezone.utc)
    target = Path(resume_target) if resume_target is not None else output_root / episode / at.strftime('%Y%m%dT%H%M%S%fZ')
    if not target.is_relative_to(output_root) or target.is_symlink() or any(p.is_symlink() for p in target.parents): raise ValueError('OUTPUT_SYMLINK_OR_ESCAPE')
    target.mkdir(parents=True, exist_ok=resume_target is not None)
    previous = json.loads((target/'receipt.json').read_text()) if (target/'receipt.json').exists() else {}
    receipt = {'schema': 'drive-candidate-receive/v1', 'at': previous.get('at', at.isoformat()), 'episode': episode,
        'revision': None, 'data_as_of': None,
        'platform_source': 'DRYRUN_TRANSPORT_ONLY' if dryrun else 'CLAUDE_APP_DECLARED_NOT_INDEPENDENTLY_VERIFIED',
        'files': [], 'warnings': [], 'complete': False, 'canonicalWrites': 0, 'registryWrites': 0, 'notionWrites': 0}
    previous_rows = {row['name']: row for row in previous.get('files', [])}
    if previous and previous.get('episode') != episode: raise ValueError('RECEIPT_EPISODE_MISMATCH')
    for name in NAMES:
        ident = ids.get(name)
        if not ident:
            receipt['warnings'].append(name + ': missing declared ID'); continue
        try:
            path = target / name
            if path.is_symlink(): raise ValueError('OUTPUT_SYMLINK')
            prior = previous_rows.get(name)
            if prior:
                raw = path.read_bytes()
                if prior['driveId'] != ident or len(raw) != prior['bytes'] or hashlib.sha256(raw).hexdigest() != prior['sha256']:
                    raise ValueError('SAVED_ORIGINAL_CONFLICT')
                receipt['files'].append(prior)
                continue
            meta = drive.metadata(ident)
            if meta.get('id') != ident: raise ValueError('METADATA_ID_MISMATCH')
            if check_names and meta.get('title') != name: receipt['warnings'].append(name + ': Drive filename mismatch')
            if revision_folder_id and revision_folder_id not in (meta.get('parent_ids') or []):
                receipt['warnings'].append(name + ': declared r<N> parent mismatch')
            if meta.get('mime_type') != 'text/markdown': receipt['warnings'].append(name + ': MIME is not text/markdown; original retained')
            raw = drive.raw(meta)
            if path.exists():
                if path.read_bytes() != raw: raise ValueError('SAVED_ORIGINAL_CONFLICT')
            else:
                with path.open('xb') as stream: stream.write(raw)
            receipt['files'].append({'name': name, 'driveId': ident, 'drive_name': meta.get('title'),
                'mime': meta.get('mime_type'), 'parent_ids': meta.get('parent_ids'), 'bytes': len(raw),
                'sha256': hashlib.sha256(raw).hexdigest(), 'modifiedTime': meta.get('modified_time'), 'path': str(path)})
            # Persist each original before the next external read, for process interruption.
            save_json(target/'receipt.json', receipt)
            try:
                text = raw.decode('utf-8')
                if not text.strip(): receipt['warnings'].append(name + ': empty text')
                if not re.search(r'https?://|來源|source', text, re.I): receipt['warnings'].append(name + ': no source marker; review manually')
            except UnicodeError: receipt['warnings'].append(name + ': invalid UTF-8; original bytes retained')
        except Exception as error:
            receipt['warnings'].append(name + ': download failed (' + type(error).__name__ + ')')
    if revision_folder_id:
        try:
            listing = drive.listing(revision_folder_id)
            rows = listing.get('files', [])
            observed = {row.get('id') for row in rows}
            receipt['revision_listing'] = {'folder_id': revision_folder_id, 'files': [{'id': r.get('id'), 'name': r.get('title')} for r in rows],
                'completeness': listing.get('completeness')}
            if set(declared) != observed: receipt['warnings'].append('r<N> listing differs from declared IDs (corroboration only)')
        except Exception as error: receipt['warnings'].append('r<N> listing unavailable (' + type(error).__name__ + ')')
    else: receipt['warnings'].append('r<N> folder ID absent; listing corroboration unavailable')
    if resume_target is None: receipt['warnings'].append('revision unknown on manual three-ID route')
    receipt['missing'] = [name for name in NAMES if name not in {row['name'] for row in receipt['files']}]
    receipt['complete'] = (not dryrun and len(receipt['files']) == 3 and len(set(declared)) == 3
        and all(row['drive_name'] == row['name'] and row['mime'] == 'text/markdown' for row in receipt['files']))
    if len(set(declared)) != len(declared): receipt['warnings'].append('duplicate declared IDs; not complete')
    save_json(target/'receipt.json', receipt)
    warning_path = target/'warnings.md'
    if warning_path.is_symlink(): raise ValueError('OUTPUT_SYMLINK')
    warning_path.write_text('# 收件警告（不擋已收候選稿）\n\n' + '\n'.join('- ' + warning for warning in receipt['warnings']) + '\n')
    return target, receipt


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--episode', required=True)
    for name in NAMES: parser.add_argument('--' + name.removesuffix('.md') + '-id')
    parser.add_argument('--revision-folder-id')
    parser.add_argument('--dryrun', action='store_true', help='Transport exercise only; never claim three candidate drafts received')
    parser.add_argument('--output-root', type=Path, default=Path(__file__).resolve().parents[1] / 'review/drive-writing')
    args = parser.parse_args()
    drive = ReadonlyDrive()
    try:
        ids = {name: getattr(args, name.removesuffix('.md').replace('-', '_') + '_id') for name in NAMES}
        target, receipt = receive(args.episode, ids, args.output_root, drive, args.revision_folder_id, dryrun=args.dryrun)
        print(json.dumps({'path': str(target), 'received': len(receipt['files']), 'complete': receipt['complete'], 'warnings': len(receipt['warnings'])}))
    finally: drive.close()


if __name__ == '__main__': main()
