"""Read-only Apps adapter. A full bounded page is never proof of completeness."""
import sys
sys.dont_write_bytecode = True
import base64, importlib.util, re
from pathlib import Path

DEFAULT_PAGE_LIMIT = 100
SCAN_LIMITS = (100, 200, 400, 800, 1600)
REQUIRED = {'google_drive.list_folder', 'google_drive.get_file_metadata', 'google_drive.fetch'}
ALLOWED = REQUIRED | {'google_drive.search'}
INCOMPLETE_FLAGS = ('incomplete', 'incompleteSearch', 'partial', 'truncated')
FLAGS = ('has_more', 'hasMore', 'next_page_token', 'nextPageToken', 'next_cursor', 'nextCursor') + INCOMPLETE_FLAGS


def listing_completeness(value, page_limit):
    if not isinstance(value, dict) or not isinstance(value.get('files'), list): raise ValueError('LIST_INVALID_ROWS')
    if type(page_limit) is not int or page_limit <= 0: raise ValueError('INVALID_LIST_PAGE_LIMIT')
    if any(value.get(flag) for flag in FLAGS): raise ValueError('LIST_INCOMPLETE')
    if any(not isinstance(row, dict) for row in value['files']): raise ValueError('LIST_INVALID_ROWS')
    if 'complete' in value and value['complete'] is not True: raise ValueError('LIST_INCOMPLETE')
    if len(value['files']) >= page_limit: raise ValueError('LIST_LIMIT_REACHED')
    return 'declared_complete' if value.get('complete') is True else 'below_top_k_no_flags'


def relist_start_limits(baseline=None):
    """Allowed first top_k of a scan series for one folder.

    A folder's first series starts at DEFAULT_PAGE_LIMIT. Once this run has a
    complete listing of the folder (baseline rows), a later relist may also start
    at the smallest scan limit strictly above that proven count; never higher.
    """
    if baseline is None:
        return (DEFAULT_PAGE_LIMIT,)
    if not isinstance(baseline, list) or any(not isinstance(row, dict) for row in baseline):
        raise ValueError('LIST_SCAN_BASELINE_INVALID')
    ids = [row.get('id') for row in baseline]
    if any(not isinstance(ident, str) or not ident for ident in ids) or len(ids) != len(set(ids)):
        raise ValueError('LIST_SCAN_BASELINE_INVALID')
    above = [limit for limit in SCAN_LIMITS if limit > len(ids)]
    return (DEFAULT_PAGE_LIMIT,) if not above or above[0] == DEFAULT_PAGE_LIMIT else (DEFAULT_PAGE_LIMIT, above[0])


def listing_scan(value, limit, previous=None, baseline=None):
    """The Apps list tool has no cursor: widen bounded scans, never invent a cursor.

    baseline: rows of this folder's last complete listing in the same run, if any.
    """
    if type(limit) is not int or limit not in SCAN_LIMITS:
        raise ValueError('LIST_SCAN_LIMIT_INVALID')
    if not isinstance(value, dict) or not isinstance(value.get('files'), list):
        raise ValueError('LIST_INVALID_ROWS')
    if any(not isinstance(row, dict) for row in value['files']):
        raise ValueError('LIST_INVALID_ROWS')
    ids = [row.get('id') for row in value['files']]
    if any(not isinstance(ident, str) or not ident for ident in ids) or len(ids) != len(set(ids)):
        raise ValueError('LIST_INVALID_OR_DUPLICATE_IDS')
    if previous is not None:
        prior_limit, prior_rows = previous
        if prior_limit == SCAN_LIMITS[-1] or limit != SCAN_LIMITS[SCAN_LIMITS.index(prior_limit) + 1]:
            raise ValueError('LIST_SCAN_SEQUENCE_INVALID')
        if not isinstance(value, dict) or not isinstance(value.get('files'), list):
            raise ValueError('LIST_INVALID_ROWS')
        # No silent provider cap or disappearing rows between scans.
        old = {row.get('id') for row in prior_rows}
        new = {row.get('id') for row in value['files'] if isinstance(row, dict)}
        if None in old or None in new or not old <= new or len(new) <= len(old):
            raise ValueError('LIST_SCAN_NO_PROGRESS_OR_DRIFT')
    elif limit not in relist_start_limits(baseline):
        raise ValueError('LIST_SCAN_SEQUENCE_INVALID')
    elif limit != DEFAULT_PAGE_LIMIT:
        # Skipping 100 is only sound if no previously proven ID went missing.
        if not {row['id'] for row in baseline} <= set(ids):
            raise ValueError('LIST_SCAN_BASELINE_DRIFT')
    try:
        return listing_completeness(value, limit)
    except ValueError as error:
        if str(error) == 'LIST_LIMIT_REACHED' and len(value['files']) == limit and limit < SCAN_LIMITS[-1]:
            return None
        raise


def app_server():
    source = Path(__file__).parent / 'drive-session/readonly-apps-client.py'
    spec = importlib.util.spec_from_file_location('readonly_apps_client', source)
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
    return module.AppServer(apps_only=True)


class NativeDrive:
    def __init__(self, client=None):
        self.client = client if client is not None else app_server()
        try:
            self.client.open()
            self.tools = {}
            for server in self.client.inventory():
                if server.get('name') != 'codex_apps': continue
                values = server.get('tools', {})
                for tool in values.values() if isinstance(values, dict) else values:
                    if isinstance(tool, dict) and tool.get('name') in ALLOWED:
                        self.tools[tool['name']] = tool
            if not REQUIRED <= set(self.tools): raise ValueError('READONLY_TOOLS_UNAVAILABLE')
            schema = self.tools['google_drive.list_folder'].get('inputSchema', self.tools['google_drive.list_folder'].get('input_schema', {}))
            props = schema.get('properties', {})
            top = props.get('top_k', {})
            # 07c proved this exact schema. A changed/unknown contract needs review.
            if (set(props) != {'url', 'top_k'} or top.get('type') != 'integer'
                or type(top.get('default')) is not int or top['default'] != DEFAULT_PAGE_LIMIT
                or 'Maximum number of items to scan' not in top.get('description', '')):
                raise ValueError('LIST_SCHEMA_UNVERIFIED')
            self.page_limit = top['default']
        except BaseException:
            self.client.close(); raise

    def tool(self, name, arguments):
        if name not in ALLOWED: raise ValueError('READONLY_TOOL_ALLOWLIST')
        result = self.client.rpc('mcpServer/tool/call', {'threadId': self.client.thread_id,
            'server': 'codex_apps', 'tool': name, 'arguments': arguments}, timeout=60)
        if result.get('isError'): raise ValueError('DRIVE_TOOL_ERROR')
        value = result.get('structuredContent')
        if not isinstance(value, dict): raise ValueError('DRIVE_RESPONSE_NOT_STRUCTURED')
        return value

    def listing(self, ident, page_token=None):
        if page_token is not None: raise ValueError('CURSOR_UNSUPPORTED')
        if not isinstance(ident, str) or not re.fullmatch(r'[A-Za-z0-9_-]+', ident): raise ValueError('INVALID_FOLDER_ID')
        previous, scans = None, []
        for limit in SCAN_LIMITS:
            value = self.tool('google_drive.list_folder', {'url': 'https://drive.google.com/drive/folders/' + ident,
                                                         'top_k': limit})
            completeness = listing_scan(value, limit, previous)
            scans.append({'top_k': limit, 'count': len(value['files'])})
            if completeness:
                return {**value, 'next_page_token': None, 'completeness': completeness, 'scans': scans}
            previous = (limit, value['files'])
        raise ValueError('LIST_LIMIT_REACHED')

    def metadata(self, ident):
        return self.tool('google_drive.get_file_metadata', {'fileId': ident})

    def search_listing(self, ident, prefixes=(), names=()):
        """Read only matching documents, following the provider's opaque cursors.

        Unlike list_folder, the explicit document search contract is paginated:
        a missing provider cursor marks its terminal page, including a full one.
        Validate that contract before using it; never invent a continuation.
        No modification-time cutoff: old or delayed requests remain discoverable.
        """
        if not isinstance(ident, str) or not re.fullmatch(r'[A-Za-z0-9_-]+', ident):
            raise ValueError('INVALID_FOLDER_ID')
        if not prefixes and not names: raise ValueError('SEARCH_FILTER_REQUIRED')
        if any(not isinstance(s, str) or not re.fullmatch(r'[A-Za-z0-9_.-]+', s) for s in (*prefixes, *names)):
            raise ValueError('INVALID_SEARCH_NAME')
        tool = self.tools.get('google_drive.search', {})
        props = tool.get('inputSchema', tool.get('input_schema', {})).get('properties', {})
        item_types = props.get('item_type', {}).get('anyOf', [])
        cursor_types = props.get('page_token', {}).get('anyOf', [])
        if (props.get('topn', {}).get('type') != 'integer'
                or props.get('best_effort_fetch', {}).get('type') != 'boolean'
                or props.get('special_filter_query_str', {}).get('type') != 'string'
                or not any('document' in t.get('enum', []) for t in item_types)
                or {t.get('type') for t in cursor_types} != {'string', 'null'}):
            raise ValueError('SEARCH_SCHEMA_UNVERIFIED')
        conditions = ["name contains '"+s+"'" for s in prefixes] + ["name = '"+s+"'" for s in names]
        query = "'"+ident+"' in parents and trashed = false and ("+' or '.join(conditions)+')'
        rows, ids, cursors, scans = [], set(), set(), []
        cursor = None
        for _ in range(64):
            args = {'item_type': 'document', 'topn': DEFAULT_PAGE_LIMIT, 'best_effort_fetch': False,
                    'special_filter_query_str': query}
            if cursor is not None: args['page_token'] = cursor
            value = self.tool('google_drive.search', args)
            page = value.get('results')
            if not isinstance(page, list) or any(not isinstance(r, dict) for r in page):
                raise ValueError('SEARCH_INVALID_ROWS')
            if any(value.get(flag) for flag in INCOMPLETE_FLAGS): raise ValueError('LIST_INCOMPLETE')
            if 'complete' in value and value['complete'] is not True: raise ValueError('LIST_INCOMPLETE')
            token = value.get('next_page_token')
            if token is not None and (not isinstance(token, str) or not token):
                raise ValueError('SEARCH_INVALID_CURSOR')
            if any(value.get(flag) for flag in FLAGS if flag != 'next_page_token' and flag not in INCOMPLETE_FLAGS):
                raise ValueError('SEARCH_UNKNOWN_CONTINUATION')
            for row in page:
                key = row.get('id')
                if not isinstance(key, str) or not re.fullmatch(r'[A-Za-z0-9_-]+', key) or key in ids:
                    raise ValueError('SEARCH_INVALID_OR_DUPLICATE_IDS')
                title = row.get('title')
                if (not isinstance(title, str) or not isinstance(row.get('mime_type'), str)
                        or ident not in (row.get('parent_ids') or [])):
                    raise ValueError('SEARCH_METADATA_FILTER_DRIFT')
                ids.add(key)
            # Drive contains is a superset, e.g. _old-ANS-... also matches ANS-.
            # Read every provider page, then retain only the requested names.
            rows.extend(r for r in page if r['title'] in names or any(r['title'].startswith(p) for p in prefixes))
            scans.append({'count': len(page), 'has_next': token is not None})
            if token is None:
                return {'files': rows, 'next_page_token': None, 'completeness': 'filtered_provider_pages', 'scans': scans}
            if token in cursors: raise ValueError('SEARCH_CURSOR_NO_PROGRESS')
            cursors.add(token); cursor = token
        raise ValueError('SEARCH_PAGE_LIMIT_REACHED')

    def raw(self, meta):
        if (meta.get('mime_type') or '').startswith('application/vnd.google-apps.'):
            raise ValueError('NATIVE_DOCUMENT_IS_NOT_ORIGINAL')
        ident = meta.get('id')
        if not isinstance(ident, str) or not re.fullmatch(r'[A-Za-z0-9_-]+', ident): raise ValueError('INVALID_FILE_ID')
        # Build canonical URLs from validated IDs, never follow retrieved URLs.
        value = self.tool('google_drive.fetch', {'url': 'https://drive.google.com/file/d/' + ident + '/view',
                                                'download_raw_file': True, 'include_base64': True})
        encoded = value.get('b64_string')
        if not isinstance(encoded, str) or len(encoded) > 6*1024*1024: raise ValueError('RAW_BYTES_MISSING_OR_LIMIT')
        raw = base64.b64decode(encoded, validate=True)
        if len(raw) > 4*1024*1024 or type(value.get('file_size_bytes')) is not int or len(raw) != value['file_size_bytes']:
            raise ValueError('RAW_SIZE_MISMATCH_OR_LIMIT')
        return raw

    def close(self): return self.client.close()
