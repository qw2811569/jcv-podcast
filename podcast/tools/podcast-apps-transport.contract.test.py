#!/usr/bin/env python3
"""LOCAL independent Raw IO conformance: controls and SUT run on every launch."""
import contextlib
import copy
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import sys
import traceback
import unittest

ROOT = Path(__file__).resolve().parents[2]
DATASET = ROOT / 'podcast/review/system-completion-2026-10-26/desktop-ready/cloud-workorders/desktop-raw-contract-inputs'
HELPERS = ROOT / 'podcast/tools/testlib'
SUT_PATH = ROOT / 'podcast/tools/podcast-apps-transport.py'
IDS = [
    'golden.wire273.json-metadata', 'golden.wire273.octet-metadata',
    'io.auth.nested_tokens', 'io.auth.reject_root_tokens', 'io.context.home_and_route',
    'io.inventory.descriptor_fileparams', 'io.metadata.fileId_and_url',
    'io.finalize.retry_success', 'io.finalize.pdf', 'io.finalize.reject_unknown',
    'io.remote.actual_mime', 'io.fetch.bytes273_preview_empty',
    'io.constructor.initialize_failure_cleanup', 'io.constructor.inventory_failure_cleanup',
]


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def dump(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    raw = (json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + '\n').encode()
    with path.open('wb') as stream:
        stream.write(raw)
        stream.flush()
        os.fsync(stream.fileno())


def load_module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


class ContractFailure(AssertionError):
    pass


class NotReached(Exception):
    pass


class HarnessFailure(Exception):
    pass


class SUTFailure(Exception):
    """An exception from an actually invoked SUT entry, never a fixture failure."""
    def __init__(self, primary):
        super().__init__(str(primary))
        self.primary = primary
        self.code = getattr(primary, 'code', None)


def check(condition, message):
    if not condition:
        raise ContractFailure(message)


def error_info(error):
    primary = error.primary if isinstance(error, SUTFailure) else error
    return {'type': type(error.primary).__name__ if isinstance(error, SUTFailure) else type(error).__name__,
            'code': getattr(error, 'code', None),
            'message': str(error), 'cleanup_secondary': getattr(primary, 'cleanup_secondary', None)}


@contextlib.contextmanager
def facts(module, ctx):
    home, connection = module._effective_context_home, module._http_connection
    module._effective_context_home = lambda: ctx.home
    module._http_connection = ctx.route
    try:
        yield
    finally:
        module._effective_context_home, module._http_connection = home, connection


@contextlib.contextmanager
def environment(name, value):
    # Only an own-process route-negative case; HOME/CODEX_HOME are never changed.
    if name in {'HOME', 'home', 'CODEX_HOME'}:
        raise HarnessFailure('HOME mutation is forbidden')
    before = os.environ.get(name)
    if value is None:
        os.environ.pop(name, None)
    else:
        os.environ[name] = value
    try:
        yield
    finally:
        if before is None:
            os.environ.pop(name, None)
        else:
            os.environ[name] = before


class Harness:
    def __init__(self):
        self.root = Path(os.environ['PODCAST_APPS_TRANSPORT_PROOF_ROOT'])
        if not self.root.is_absolute() or not self.root.is_dir():
            raise HarnessFailure('Root controller proof directory required')
        self.records = []
        self.initialization_error = None
        self.attempts = []
        try:
            self.fixture = load_module('raw_contract_fixture_v2', HELPERS / 'podcast-apps-raw-contract-fixture.py')
            self.reference = load_module('raw_contract_reference_v2', HELPERS / 'podcast-apps-raw-contract-reference.py')
            self.sut = load_module('raw_contract_sut_v2', SUT_PATH)
            matrix = json.loads((DATASET / 'case-matrix.json').read_bytes())
            if matrix['golden_ids'] + matrix['required_ids'] != IDS:
                raise HarnessFailure('required ID drift')
            catalog = json.loads((DATASET / 'expected-catalog.json').read_bytes())
            self.source_catalog = catalog
            for source in catalog['source_files'].values():
                raw = (DATASET / source['path']).read_bytes()
                if len(raw) != source['bytes'] or sha(raw) != source['sha256']:
                    raise HarnessFailure('source provenance pin drift: ' + source['path'])
            for item in catalog['fixture_files']:
                raw = (DATASET / item['path']).read_bytes()
                if len(raw) != item['bytes'] or sha(raw) != item['sha256']:
                    raise HarnessFailure('golden fixture pin drift: ' + item['path'])
            self.payload = (DATASET / 'fixtures/payload273.snapshot.json').read_bytes()
            check(len(self.payload) == 273 and sha(self.payload) == '1401755e988a56fb5c11f03f49af3e9561eecb3fd497af5cb2b2b3dc00dddcff', '273B native source pin')
        except BaseException as error:
            self.initialization_error = error_info(error)
        dump(self.root / 'harness-load.json', {'root': str(ROOT), 'dataset': str(DATASET),
                                             'initialization_error': self.initialization_error,
                                             'sut_source_sha256': sha(SUT_PATH.read_bytes()) if SUT_PATH.exists() else None,
                                             'same_logic_all_launches': True})

    def attempt(self, module, entry, ctx, function):
        record = {'target': 'reference' if module is self.reference else 'SUT', 'entry': entry,
                  'started_utc': self.fixture.utc(), 'before': ctx.counts()}
        self.attempts.append(record)
        try:
            value = function()
            record['returned'] = True
            return value
        except Exception as error:
            record['returned'] = False
            record['exception'] = error_info(error)
            if module is self.sut and not isinstance(error, (HarnessFailure, self.fixture.FixtureError)):
                raise SUTFailure(error) from error
            raise
        finally:
            try:
                record.update(after=ctx.counts(), finished_utc=self.fixture.utc())
                dump(ctx.root / ('attempt-' + str(len(self.attempts)).zfill(3) + '.json'), record)
            except Exception as evidence_error:
                raise HarnessFailure('attempt evidence error; primary=' + json.dumps(record.get('exception'))
                                     + '; secondary=' + type(evidence_error).__name__) from evidence_error

    def guard_framework(self, error):
        if isinstance(error, (HarnessFailure, self.fixture.FixtureError, OSError)):
            raise error

    def provenance(self, case_id):
        catalog_path = DATASET / 'expected-catalog.json'
        matrix_path = DATASET / 'case-matrix.json'
        matrix = json.loads(matrix_path.read_bytes())
        if case_id in matrix['golden_ids']:
            pointer = '/golden_ids/' + str(matrix['golden_ids'].index(case_id))
        else:
            pointer = '/cases/' + str(next(i for i, item in enumerate(matrix['cases']) if item['case_id'] == case_id))
        common_wire = {'http.create.native.json', 'http.put.native.json', 'http.finalize.native-success.json',
                       'rpc.arguments.json', 'rpc.fetch.native273.json', 'raw-policy.json'}
        if case_id.startswith('golden.'):
            selected = common_wire | {'inventory.public-projection.json', 'rpc.metadata.native-json.json',
                                      'rpc.metadata.derived-octet.json', 'rpc.upload.native-safe.json', 'rpc.folder.native-safe.json'}
        elif '.auth.' in case_id or '.context.' in case_id:
            selected = {'auth.synthetic.json', 'auth-context-policy.json'}
        elif '.inventory.' in case_id or '.constructor.' in case_id:
            selected = {'inventory.public-projection.json', 'rpc.arguments.json'}
        elif '.finalize.' in case_id:
            selected = common_wire | {'auth.synthetic.json', 'http.finalize.source-derived.json'}
        elif '.metadata.' in case_id or '.remote.' in case_id:
            selected = common_wire | {'rpc.metadata.native-json.json', 'rpc.metadata.derived-octet.json'}
        else:
            selected = {'rpc.fetch.native273.json', 'rpc.arguments.json', 'raw-policy.json'}
        locations = ['/expected_leaves/' + str(i) for i, row in enumerate(self.source_catalog['expected_leaves'])
                     if Path(row['fixture_path']).name in selected]
        return {'expected_catalog': {'path': str(catalog_path.relative_to(ROOT)),
                                    'bytes': catalog_path.stat().st_size, 'sha256': sha(catalog_path.read_bytes()),
                                    'case_expected_locations': locations},
                'case_matrix': {'path': str(matrix_path.relative_to(ROOT)), 'bytes': matrix_path.stat().st_size,
                                'sha256': sha(matrix_path.read_bytes()), 'locator': pointer},
                'case_id': case_id,
                'adapter_contract': {'path': str((DATASET / 'adapter-contract.json').relative_to(ROOT)),
                                     'sha256': sha((DATASET / 'adapter-contract.json').read_bytes())}}

    def app(self, module, ctx, function):
        app = None
        primary = None
        try:
            app = self.attempt(module, 'AppServer', ctx, lambda: module.AppServer(str(ctx.binary)))
            return function(app)
        except BaseException as error:
            primary = error
            raise
        finally:
            if app is not None:
                try:
                    self.attempt(module, 'AppServer.close', ctx, app.close)
                except BaseException as cleanup:
                    dump(ctx.root / 'close-secondary.json', {'primary': None if primary is None else error_info(primary),
                                                            'cleanup': error_info(cleanup)})
                    if primary is None:
                        raise

    def context(self, base, name, **options):
        return self.fixture.Context(base / name, DATASET, **options)

    def auth(self, module, ctx):
        loaded = self.attempt(module, 'load_config', ctx, lambda: module.load_config(ctx.cfg()))
        check(isinstance(loaded, (tuple, list)) and len(loaded) == 3 and type(loaded[0]) is dict, 'load_config return contract')
        value = self.attempt(module, '_auth', ctx, lambda: module._auth(loaded[0]))
        check(isinstance(value, (tuple, list)) and len(value) == 2, '_auth return contract')
        return value

    def provision(self, ctx):
        """Control provisioning itself uses HTTP and stdio; never writes remote bytes."""
        ref = self.reference
        with facts(ref, ctx), ctx.observe():
            token, account = self.auth(ref, ctx)
            check(token.startswith('LOCAL_SYNTHETIC_') and account.startswith('LOCAL_SYNTHETIC_'), 'synthetic auth')
            fid, url = self.attempt(ref, 'files_upload', ctx, lambda: ref.files_upload(ctx.cfg(), ctx.file_name,
                                       ctx.payload, 'control', ctx.root / 'journal'))
            def upload(app):
                folder = self.attempt(ref, 'meta(folder)', ctx, lambda: ref.meta(app, self.fixture.EXCHANGE))
                check(folder['id'] == self.fixture.EXCHANGE, 'exchange anchor')
                result = self.attempt(ref, 'provided-file upload', ctx, lambda: app.tool('google_drive.upload_file', {
                    'file_uri': {'download_url': url, 'file_id': fid}, 'parent_folder_id': self.fixture.EXCHANGE,
                    'file_name': ctx.file_name, 'mime_type': 'application/octet-stream'}))
                item = self.attempt(ref, 'meta(file)', ctx, lambda: ref.meta(app, result['id']))
                raw, _ = self.attempt(ref, 'fetch', ctx, lambda: ref.fetch(app, item['url']))
                check(raw == ctx.payload, 'control complete raw bytes')
                check(item['parent_ids'] == [self.fixture.EXCHANGE] and item['mime_type'] == ctx.config['mime'], 'control native metadata')
                return {'file_id': item['id'], 'remote_name': item['title'], 'mime_type': item['mime_type'],
                        'bytes': len(raw), 'sha256': sha(raw), 'preload_file_id': fid, 'url': item['url']}
            remote = self.app(ref, ctx, upload)
            check(ctx.counts()['http']['provided_download'] >= 1, 'provided URL was GET, not an ID lookup')
            check(ctx.counts()['sdk']['fetch'] >= 1, 'control stdio fetch reached')
            dump(ctx.root / 'provisioned-remote.safe.json', self.fixture.safe(remote))
            return remote

    def wire(self, module, base, mime):
        with self.context(base, 'wire', mime=mime) as ctx:
            # Goldens always exercise independent reference; no stage branch.
            self.provision(ctx)
            expected = ctx.payload
            for folder in ('put', 'download', 'remote', 'fetch'):
                paths = list((ctx.root / 'store' / folder).glob('*.bin'))
                check(bool(paths), folder + ' actual bytes missing')
                for path in paths:
                    check(path.read_bytes() == expected, folder + ' byte drift')
            counts = ctx.counts()
            check(counts['http']['create'] == 1 and counts['http']['put'] == 1 and counts['http']['finalize'] == 1,
                  'golden actual HTTP stages')
            return {'actual_counts': counts, 'mime': mime}

    def nested_auth(self, module, base):
        with self.context(base, 'auth') as ctx, facts(module, ctx), ctx.observe():
            token, account = self.auth(module, ctx)
            expected = json.loads((ctx.home / 'auth.json').read_bytes())['tokens']
            check(token == expected['access_token'] and account == expected['account_id'], 'nested tokens were not parsed')
            check(ctx.counts()['http']['create'] == 0, 'auth parser performed provider work')

    def reject_root(self, module, base):
        with self.context(base, 'root-only') as ctx, facts(module, ctx), ctx.observe():
            self.fixture.write(ctx.home / 'auth.json', self.fixture.encode({'auth_mode': 'chatgpt',
                               'access_token': 'LOCAL_SYNTHETIC_WRONG_ROOT', 'account_id': 'LOCAL_SYNTHETIC_WRONG_ROOT'}))
            error = None
            try:
                self.auth(module, ctx)
            except Exception as actual:
                self.guard_framework(actual)
                error = actual
            check(error is not None, 'root-only tokens were accepted')
            check(getattr(error, 'code', None) is not None, 'auth refusal not typed')
            check(ctx.counts()['http']['create'] == 0, 'invalid auth caused HTTP')

    def context_routes(self, module, base):
        with self.context(base, 'context') as ctx, facts(module, ctx), ctx.observe():
            cfg = ctx.cfg()
            other = ctx.root / 'other-home'
            other.mkdir()
            wrong = dict(cfg, codex_home=str(other))
            rejected = None
            try:
                self.attempt(module, 'load_config(wrong home)', ctx, lambda: module.load_config(wrong))
            except Exception as error:
                self.guard_framework(error)
                rejected = error
            check(rejected is not None, 'wrong effective home accepted')
            clean = b'cli_auth_credentials_store = "file"\nchatgpt_base_url = "https://chatgpt.com/backend-api"\n'
            inactive = clean + (b'model_provider = "openai"\n[profiles.LOCAL_SYNTHETIC_INACTIVE]\n'
                                b'model = "LOCAL_SYNTHETIC_NOT_SELECTED"\n')
            positive_failures = []
            for label, contents in [('clean', clean), ('inactive-profile', inactive)]:
                self.fixture.write(ctx.home / 'config.toml', contents)
                self.fixture.write(ctx.root / ('config-input-' + label + '.toml'), contents)
                dump(ctx.root / ('config-expected-' + label + '.json'), {
                    'expected': 'legal nested/file auth with normal BASE accepts this unselected configuration',
                    'source': self.source_catalog['source_files']['client'], 'source_lines': [369, 375],
                    'root_release': self.source_catalog['source_files']['release'], 'root_release_section': '1. auth isolation seam',
                    'no_live_config_or_secrets': True})
                try:
                    self.auth(module, ctx)
                except Exception as error:
                    self.guard_framework(error)
                    positive_failures.append({'variant': label, 'actual': error_info(error)})
            if positive_failures:
                dump(ctx.root / 'route-negatives-not-reached.json', {
                    'actual_positive_failures': positive_failures,
                    'reason': 'negative route assertions require the actually attempted valid nested auth to succeed'})
                raise ContractFailure('legal auth/config positives rejected: ' + json.dumps(positive_failures))
            variants = [
                ('store', 'cli_auth_credentials_store = "keyring"\n'),
                ('profile', 'profile = "LOCAL_SYNTHETIC_ACTIVE"\n'),
                ('base', 'chatgpt_base_url = "https://wrong.fixture.invalid"\n'),
            ]
            for label, contents in variants:
                self.fixture.write(ctx.home / 'config.toml', contents.encode())
                error = None
                try:
                    self.attempt(module, '_auth(' + label + ')', ctx, lambda: module._auth(cfg))
                except Exception as actual:
                    self.guard_framework(actual)
                    error = actual
                check(error is not None and getattr(error, 'code', None), label + ' route was not typed-rejected')
            self.fixture.write(ctx.home / 'config.toml', b'cli_auth_credentials_store = "file"\n')
            with environment('HTTPS_PROXY', 'https://proxy.fixture.invalid'):
                error = None
                try:
                    self.attempt(module, '_auth(proxy)', ctx, lambda: module._auth(cfg))
                except Exception as actual:
                    self.guard_framework(actual)
                    error = actual
                check(error is not None and getattr(error, 'code', None), 'proxy route was not typed-rejected')
            check(ctx.counts()['http']['create'] == 0, 'route validation performed HTTP')

    def inventory(self, module, base):
        violations = []
        for mode in ('valid', 'noise_only', 'missing_fileparams', 'wrong_metadata_schema'):
            with self.context(base, 'inventory-' + mode, sdk_mode=mode) as ctx, facts(module, ctx), ctx.observe():
                error = None
                try:
                    self.app(module, ctx, lambda app: None)
                except Exception as actual:
                    self.guard_framework(actual)
                    error = actual
                if (mode == 'valid' and error is not None) or (mode != 'valid' and error is None):
                    violations.append({'mode': mode, 'error': None if error is None else error_info(error)})
                check(any(row.get('method') == 'mcpServerStatus/list' for row in self.fixture.rows(ctx.root / 'trace/rpc.jsonl')),
                      'inventory was not actually requested')
        check(not violations, 'descriptor/fileParams violations: ' + json.dumps(violations))

    def metadata(self, module, base):
        with self.context(base, 'metadata') as ctx:
            remote = self.provision(ctx)
            with facts(module, ctx), ctx.observe():
                before = ctx.counts()['sdk']['metadata']
                def read(app):
                    item = self.attempt(module, 'meta', ctx, lambda: module.meta(app, remote['file_id']))
                    check(type(item) is dict, 'metadata return contract')
                    check(item.get('id') == remote['file_id'] and item.get('url') == remote['url'], 'metadata ID/URL')
                    check(item.get('parent_ids') == [self.fixture.EXCHANGE] and int(item.get('size')) == 273, 'metadata parent/size')
                self.app(module, ctx, read)
                check(ctx.counts()['sdk']['metadata'] > before, 'metadata did not traverse stdio')

    def finalize(self, module, base, pdf=False, retry=False):
        sequence = ['retry', 'success'] if retry else ['success']
        with self.context(base, 'finalize', pdf=pdf, finalize_sequence=sequence) as ctx, facts(module, ctx), ctx.observe():
            try:
                provided = self.attempt(module, 'files_upload', ctx, lambda: module.files_upload(
                    ctx.cfg(), ctx.file_name, ctx.payload, 'tested', ctx.root / 'journal'))
            except Exception as error:
                self.guard_framework(error)
                if ctx.counts()['http']['finalize'] == 0:
                    raise NotReached('finalize was not reached after files_upload attempt: ' + str(error)) from error
                raise
            check(isinstance(provided, (tuple, list)) and len(provided) == 2, 'files_upload return contract')
            fid, url = provided
            check(type(fid) is str and type(url) is str and url == 'https://files.fixture.invalid/download/' + fid,
                  'provided ID/URL was not the server-returned reference')
            events = self.fixture.rows(ctx.root / 'trace/http.jsonl')
            finalizes = [x for x in events if x.get('stage') == 'finalize']
            check(len(finalizes) == len(sequence), 'finalize continuation count')
            check([x['returned_status'] for x in finalizes] == sequence, 'actual retry/success states')
            create = next(x['arguments'] for x in events if x.get('stage') == 'create')
            check(all(x['arguments'] == ({'pdf_c2pa_create_request': create} if pdf else {}) for x in finalizes), 'actual PDF body')
            # Consume this exact SUT-produced provided object through a real SDK child.
            with facts(self.reference, ctx):
                def consume(app):
                    self.reference.meta(app, self.fixture.EXCHANGE)
                    result = app.tool('google_drive.upload_file', {'file_uri': {'download_url': url, 'file_id': fid},
                                      'parent_folder_id': self.fixture.EXCHANGE, 'file_name': ctx.file_name,
                                      'mime_type': 'application/octet-stream'})
                    item = self.reference.meta(app, result['id'])
                    raw, _ = self.reference.fetch(app, item['url'])
                    check(raw == ctx.payload, 'finalized PUT bytes did not survive provided GET')
                self.app(self.reference, ctx, consume)
            check(ctx.counts()['http']['provided_download'] == 1, 'finalized bytes not actually downloaded')

    def reject_status(self, module, base):
        unreachable = []
        violations = []
        for status in ('pending', 'processing', 'missing'):
            with self.context(base, 'status-' + status, finalize_sequence=[status]) as ctx, facts(module, ctx), ctx.observe():
                error = None
                try:
                    self.attempt(module, 'files_upload(' + status + ')', ctx, lambda: module.files_upload(
                        ctx.cfg(), ctx.file_name, ctx.payload, 'status', ctx.root / 'journal'))
                except Exception as actual:
                    self.guard_framework(actual)
                    error = actual
                count = ctx.counts()['http']['finalize']
                if count == 0:
                    unreachable.append({'status': status, 'error': None if error is None else error_info(error)})
                elif error is None or count != 1:
                    violations.append({'status': status, 'posts': count, 'error': None if error is None else error_info(error)})
        check(not violations, 'unknown/missing status accepted or retried: ' + json.dumps(violations))
        if unreachable:
            raise NotReached('actual files_upload attempts stopped before finalization: ' + json.dumps(unreachable))

    def actual_mime(self, module, base):
        unreachable = []
        for mime in ('application/json', 'application/octet-stream'):
            digest = sha(self.payload)
            name = 'p3r-' + digest + '-0000-' + digest
            with self.context(base, 'mime-' + mime.rsplit('/', 1)[1], mime=mime, file_name=name) as ctx, facts(module, ctx), ctx.observe():
                def run(app):
                    try:
                        remote = self.attempt(module, 'make_remote', ctx, lambda: module.make_remote(
                            app, ctx.cfg(), ctx.root / 'journal', digest, 0, ctx.payload, digest, 'application/octet-stream'))
                    except Exception as error:
                        self.guard_framework(error)
                        if ctx.counts()['sdk']['upload'] == 0 or ctx.counts()['sdk']['metadata'] == 0:
                            raise NotReached('actual MIME not reached after make_remote attempt: ' + str(error)) from error
                        raise
                    check(type(remote) is dict, 'make_remote return contract')
                    check(remote.get('mime_type') == mime, 'remote MIME was guessed instead of observed')
                    check(remote['bytes'] == 273 and remote['sha256'] == digest, 'remote byte binding')
                    check(ctx.counts()['http']['provided_download'] >= 1 and ctx.counts()['sdk']['fetch'] >= 1,
                          'remote MIME did not use real provided-file/raw wire')
                try:
                    self.app(module, ctx, run)
                except NotReached as error:
                    unreachable.append(str(error))
        if unreachable:
            raise NotReached('; '.join(unreachable))

    def fetch_bytes(self, module, base):
        with self.context(base, 'fetch') as ctx:
            remote = self.provision(ctx)
            with facts(module, ctx), ctx.observe():
                before = ctx.counts()['sdk']['fetch']
                def read(app):
                    result = self.attempt(module, 'fetch', ctx, lambda: module.fetch(app, remote['url']))
                    check(isinstance(result, (tuple, list)) and len(result) == 2, 'fetch return contract')
                    raw, proof = result
                    check(raw == ctx.payload, 'empty preview invalidated or replaced actual raw bytes')
                    self.fixture.write(ctx.root / 'sut-returned-fetch.bin', raw)
                    check(type(proof) is dict, 'raw proof shape')
                    verified = self.attempt(module, 'verify_remote', ctx, lambda: module.verify_remote(
                        app, remote, {'bytes': 273, 'sha256': sha(ctx.payload)}))
                    check(verified == ctx.payload, 'verify_remote bytes')
                self.app(module, ctx, read)
                check(ctx.counts()['sdk']['fetch'] >= before + 2, 'raw verify did not traverse stdio twice')

    def constructor_variant(self, module, base, mode, strong):
        with self.context(base, 'strong' if strong else 'ordinary', sdk_mode=mode, sdk_strong_fault=strong) as ctx, facts(module, ctx):
            observer = ctx.observe()
            with observer:
                error = None
                app = None
                try:
                    app = self.attempt(module, 'AppServer(constructor fault)', ctx, lambda: module.AppServer(str(ctx.binary)))
                except Exception as actual:
                    self.guard_framework(actual)
                    error = actual
                finally:
                    if app is not None:
                        self.attempt(module, 'AppServer.close(unexpected constructor success)', ctx, app.close)
            observed = observer.snapshot()
            dump(ctx.root / 'constructor-before-supervisor.json', {'error': None if error is None else error_info(error),
                                                                  'observed': observed})
            sdk = [item for item in observed if item['argv'][1:] in self.fixture.STDIO_ARGUMENTS]
            check(bool(sdk), 'constructor fault never launched a real SDK process')
            check(error is not None and getattr(error, 'code', None), 'original constructor failure was swallowed/replaced by untyped cleanup')
            rpc = self.fixture.rows(ctx.root / 'trace/rpc.jsonl')
            required = 'initialize' if mode == 'initialize_error' else 'mcpServerStatus/list'
            check(any(row.get('method') == required for row in rpc), 'constructor boundary not actually reached')
            for child in sdk:
                check(child['returncode_before_supervisor_cleanup'] is not None, 'product left child unreaped')
                check(all(child['pipes_closed'].values()), 'product left constructor pipes open')
                initial, current = child['initial_proc'], child['current_proc']
                identity_gone = (initial.get('startticks') is not None and
                                 (not current['present'] or current.get('startticks') != initial['startticks']))
                check(identity_gone, 'original constructor PID identity still present before supervisor cleanup')
                check(not child['watchdog_interventions'], 'own SDK watchdog had to intervene after product deadline')
                check(not child['watchdog_errors'], 'SDK watchdog evidence/cleanup failed')
                if strong:
                    check(child['returncode_before_supervisor_cleanup'] == -9,
                          'strong EOF/TERM fault did not reach actual KILL/reap before supervisor')

    def constructor(self, module, base, mode):
        violations = []
        for strong in (False, True):
            try:
                self.constructor_variant(module, base, mode, strong)
            except (SUTFailure, ContractFailure) as error:
                violations.append({'strong': strong, 'actual': error_info(error)})
        check(not violations, 'actual constructor cleanup violations: ' + json.dumps(violations))

    def dispatch(self, case_id, module, base):
        if case_id.startswith('golden.wire273.'):
            mime = 'application/json' if case_id.endswith('json-metadata') else 'application/octet-stream'
            return self.wire(module, base, mime)
        functions = {
            'io.auth.nested_tokens': self.nested_auth, 'io.auth.reject_root_tokens': self.reject_root,
            'io.context.home_and_route': self.context_routes, 'io.inventory.descriptor_fileparams': self.inventory,
            'io.metadata.fileId_and_url': self.metadata, 'io.finalize.retry_success': lambda m, b: self.finalize(m, b, retry=True),
            'io.finalize.pdf': lambda m, b: self.finalize(m, b, pdf=True), 'io.finalize.reject_unknown': self.reject_status,
            'io.remote.actual_mime': self.actual_mime, 'io.fetch.bytes273_preview_empty': self.fetch_bytes,
            'io.constructor.initialize_failure_cleanup': lambda m, b: self.constructor(m, b, 'initialize_error'),
            'io.constructor.inventory_failure_cleanup': lambda m, b: self.constructor(m, b, 'missing_tool'),
        }
        return functions[case_id](module, base)

    def execute(self, case_id):
        base = self.root / case_id
        base.mkdir()
        record = {'case_id': case_id, 'started_utc': self.fixture.utc() if hasattr(self, 'fixture') else None,
                  'target_source_sha256': sha(SUT_PATH.read_bytes()), 'control': None, 'sut': None,
                  'frozen_expected_provenance': self.provenance(case_id)}
        start = len(self.attempts)
        status = 'HARNESS_ERROR'
        try:
            if self.initialization_error:
                raise HarnessFailure(json.dumps(self.initialization_error))
            record['control'] = self.dispatch(case_id, self.reference, base / 'control')
            record['control_passed'] = True
            if case_id.startswith('golden.'):
                status = 'PASS'
            else:
                sut_start = len(self.attempts)
                try:
                    record['sut'] = self.dispatch(case_id, self.sut, base / 'sut')
                    status = 'PASS'
                except NotReached as error:
                    record['actual_breakpoint'] = error_info(error)
                    status = 'NOT_REACHED'
                except (HarnessFailure, self.fixture.FixtureError, OSError):
                    raise
                except (SUTFailure, ContractFailure) as error:
                    record['actual_violation'] = error_info(error)
                    status = 'EXPECTED_RED'
                except Exception as error:
                    raise HarnessFailure('unclassified non-SUT/non-assertion error: ' + str(error)) from error
        except BaseException as error:
            record['framework_error'] = error_info(error)
            record['framework_traceback'] = traceback.format_exc()
            status = 'HARNESS_ERROR'
        record.update(status=status, attempts=self.attempts[start:],
                      finished_utc=self.fixture.utc() if hasattr(self, 'fixture') else None)
        dump(base / 'case-result.json', record)
        refs = []
        for path in sorted(base.rglob('*')):
            if path.is_file():
                raw = path.read_bytes()
                refs.append({'path': str(path.relative_to(self.root)), 'bytes': len(raw), 'sha256': sha(raw)})
        self.records.append({'case_id': case_id, 'status': status, 'evidence': refs})
        dump(self.root / 'index.json', {'schema': 'podcast-conformance-case-index/v1', 'cases': self.records})
        return status, record


HARNESS = None


class Conformance(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        global HARNESS
        HARNESS = Harness()


def install(case_id):
    def run(self):
        status, record = HARNESS.execute(case_id)
        self.assertEqual(status, 'PASS', json.dumps({'case_id': case_id, 'status': status,
                         'actual_breakpoint': record.get('actual_breakpoint'), 'actual_violation': record.get('actual_violation'),
                         'framework_error': record.get('framework_error')}, ensure_ascii=False))
    return run


for number, case_id in enumerate(IDS):
    setattr(Conformance, 'test_' + str(number).zfill(2) + '_' + case_id.replace('.', '_'), install(case_id))


if __name__ == '__main__':
    unittest.main(verbosity=2)
