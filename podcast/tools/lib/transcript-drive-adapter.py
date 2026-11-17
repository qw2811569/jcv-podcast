"""Scoped Drive byte exchange using the existing Apps transport, zero model turns."""
import importlib.util
from pathlib import Path
import re

CACHE_FOLDER = '1ltyzc0kflbXpT1b-7QyjGjf63-IfLfUQ'


def load_reader():
    spec = importlib.util.spec_from_file_location('transcript_native', Path(__file__).with_name('drive-native-adapter.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class TranscriptDrive:
    def __init__(self, spool, *, reader=None):
        # Connect only after tick has persisted its local attempt. A transport
        # startup failure must leave status just like a later Drive outage.
        self.reader = reader
        self.spool = Path(spool)
        self.ids = set()

    def connect(self):
        if self.reader is None:
            self.reader = load_reader().NativeDrive()

    def listing(self, folder):
        if folder != CACHE_FOLDER:
            raise ValueError('TRANSCRIPT_FOLDER_DENIED')
        self.connect()
        rows = self.reader.listing(folder)['files']
        self.ids.update(row['id'] for row in rows)
        return rows

    def metadata(self, ident):
        if ident not in self.ids:
            raise ValueError('TRANSCRIPT_FILE_DENIED')
        return self.reader.metadata(ident)

    def raw(self, meta):
        if meta.get('id') not in self.ids or CACHE_FOLDER not in meta.get('parent_ids', []):
            raise ValueError('TRANSCRIPT_FILE_DENIED')
        return self.reader.raw(meta)

    def put(self, folder, name, raw):
        match = re.fullmatch(r'ep([1-9]\d*)-(?:audio\.srt|correction-input\.txt)(?:\.meta\.json)?', name)
        if folder != CACHE_FOLDER or not (name == 'transcript-status.json' or match and int(match[1]) >= 71):
            raise ValueError('TRANSCRIPT_WRITE_DENIED')
        if not raw or len(raw) > 4 * 1024 * 1024:
            raise ValueError('TRANSCRIPT_WRITE_SIZE')

        def find():
            rows = [r for r in self.listing(folder) if r.get('title') == name]
            if len(rows) > 1:
                raise ValueError('DUPLICATE_DRIVE_NAME:' + name)
            if not rows:
                return None
            meta = self.metadata(rows[0]['id'])
            if meta.get('title') != name or folder not in meta.get('parent_ids', []):
                raise ValueError('DRIVE_METADATA_MISMATCH:' + name)
            return meta

        prior = find()
        if prior:
            if self.raw(prior) == raw:
                return prior['id']
            if name != 'transcript-status.json':
                raise ValueError('DRIVE_CONTENT_CONFLICT:' + name)
        self.spool.mkdir(parents=True, exist_ok=True, mode=0o700)
        local = self.spool / name
        if local.is_symlink():
            raise ValueError('SYMLINK_UPLOAD')
        local.write_bytes(raw)
        local.chmod(0o600)
        args = {'file_uri': str(local.resolve()),
            'mime_type': 'application/json' if name.endswith('.json') else 'text/plain'}
        if prior:
            tool = 'google_drive.update_file'
            args['fileId'] = prior['id']
        else:
            tool = 'google_drive.upload_file'
            args.update(file_name=name, parent_folder_id=folder)
        reply = self.reader.client.rpc('mcpServer/tool/call', {
            'threadId': self.reader.client.thread_id, 'server': 'codex_apps',
            'tool': tool, 'arguments': args}, timeout=90)
        value = reply.get('result', reply)
        if value.get('isError'):
            # Leave the exact provider error in state. Never trust a failed reply
            # as absence: the next tick reconciles name + bytes before any write.
            structured = value.get('structuredContent')
            error = structured.get('error') if isinstance(structured, dict) else None
            if not isinstance(error, str) or not error:
                error = '\n'.join(row['text'] for row in value.get('content', [])
                    if row.get('type') == 'text' and isinstance(row.get('text'), str))
            raise RuntimeError(error or 'DRIVE_WRITE_UNKNOWN')
        after = find()
        if not after or prior and prior['id'] != after['id'] or self.raw(after) != raw:
            raise ValueError('DRIVE_READBACK_MISMATCH:' + name)
        return after['id']

    def close(self):
        if self.reader is not None:
            self.reader.close()
