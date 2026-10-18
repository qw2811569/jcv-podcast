#!/usr/bin/env python3
"""EP65 frozen material distribution; existing rclone only, no Notion writer."""
import argparse
import datetime
import fcntl
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import selectors
import socket
import stat
import subprocess
import tempfile
import time
import uuid
import zipfile

HERE = Path(__file__).resolve().parent
PODCAST = HERE.parent
CANONICAL_PODCAST = Path('/home/chenkuichen/app/jcv-podcast/podcast')
FORMAL_PODCAST = Path('/home/chenkuichen/app/jcv-podcast-formal/podcast')
PILOT = PODCAST/'review/claude-app-skills-pilot-2026-10-16'
HELPER = HERE/'ep65-package-proof.py'
MIB = 1024 * 1024
MAX_ARCHIVE = 768 * MIB
MAX_PROVIDER_BINARY = 128 * MIB
MAX_MEMBERS = 2048
SHA = re.compile(r'[a-f0-9]{64}')
FORMAL_DB = '2f241c31-5276-80b9-aacb-dec0a438b0a8'
CONFIG_KEYS = {'schema_version','episode','purpose','owner_reference','folder_path',
               'folder_id','folder_url','remote','rclone_binary','rclone_config','candidate_database_id'}
PLAN_KEYS = {'schema_version','episode','status','formal','config_sha256','package_sha256',
             'bundle_sha256','bundle_bytes','remote_name','files','proof','tool_sha256'}


def need(ok, code):
    if not ok: raise ValueError(code)


def sha(b): return hashlib.sha256(b).hexdigest()


def raw(v):
    return (json.dumps(v, sort_keys=True, ensure_ascii=False, separators=(',', ':'), allow_nan=False)+'\n').encode()


def load(b):
    def unique(pairs):
        v = {}
        for k, value in pairs:
            need(k not in v, 'JSON_DUPLICATE_KEY'); v[k] = value
        return v
    try:
        return json.loads(b, object_pairs_hook=unique, parse_constant=lambda _: need(False, 'JSON_NONFINITE'))
    except (json.JSONDecodeError, UnicodeError):
        raise ValueError('JSON_INVALID') from None


def absolute_path(value):
    need(isinstance(value, (str, Path)) and Path(value).is_absolute(), 'ABSOLUTE_PATH_REQUIRED')
    p = Path(value)
    need('..' not in p.parts, 'PATH_INVALID')
    return p


def safe_path(value):
    p = absolute_path(value)
    # Inspect ancestors before any descendant can traverse an inaccessible target.
    for node in [*reversed(p.parents), p]: need(not node.is_symlink(), 'SYMLINK_FORBIDDEN')
    return p


def relative(value):
    need(isinstance(value, str) and value and len(value) <= 4096 and not value.startswith('/')
         and '\\' not in value and '\0' not in value and not any(c in value for c in '\r\n')
         and all(p not in ('', '.', '..') for p in value.split('/')), 'PATH_INVALID')
    return value


def read(path, limit=MIB):
    path = safe_path(path)
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), 'rb') as stream:
        info = os.fstat(stream.fileno())
        need(stat.S_ISREG(info.st_mode) and 0 <= info.st_size <= limit, 'FILE_INVALID_OR_TOO_LARGE')
        b = stream.read(limit+1)
    need(len(b) <= limit, 'FILE_INVALID_OR_TOO_LARGE')
    return b


def digest_file(path, limit=MAX_ARCHIVE):
    path = safe_path(path)
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), 'rb') as stream:
        s = os.fstat(stream.fileno())
        need(stat.S_ISREG(s.st_mode) and 0 < s.st_size <= limit, 'FILE_INVALID_OR_TOO_LARGE')
        h = hashlib.sha256(); size = 0
        while b := stream.read(MIB):
            size += len(b); need(size <= limit, 'FILE_INVALID_OR_TOO_LARGE'); h.update(b)
    return h.hexdigest(), size


def writable(path):
    need(socket.gethostname().split('.')[0] != 'jcv-dev', 'PRODUCTION_HOST_FORBIDDEN')
    # Lexically deny protected roots before probing another account's filesystem.
    p = absolute_path(path)
    need(not p.is_relative_to(FORMAL_PODCAST.parent), 'CANONICAL_OUTPUT_FORBIDDEN')
    if p.is_relative_to(CANONICAL_PODCAST.parent):
        canonical_pilot = CANONICAL_PODCAST/'review/claude-app-skills-pilot-2026-10-16'
        need(PODCAST == CANONICAL_PODCAST and p.is_relative_to(canonical_pilot)
             and p.relative_to(canonical_pilot).parts
             and p.relative_to(canonical_pilot).parts[0].startswith('ep65-b3-'), 'CANONICAL_OUTPUT_FORBIDDEN')
    if p.is_relative_to(PODCAST):
        pilot = PODCAST/'review/claude-app-skills-pilot-2026-10-16'
        need(p.is_relative_to(pilot) and p.relative_to(pilot).parts
             and p.relative_to(pilot).parts[0].startswith('ep65-b3-'), 'CANONICAL_OUTPUT_FORBIDDEN')
    p = safe_path(p)
    need(p == p.resolve(), 'SYMLINK_FORBIDDEN')
    return p


def create_exact(path, b):
    path = writable(path)
    if path.exists():
        need(read(path, max(len(b), MIB)) == b, 'EXISTING_OUTPUT_CONFLICT'); return False
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600), 'wb') as f:
        f.write(b); f.flush(); os.fsync(f.fileno())
    return True


def validate_config(config):
    need(isinstance(config, dict) and set(config) == CONFIG_KEYS, 'CONFIG_SCHEMA_INVALID')
    need(config['schema_version'] == 'ep65-distribution-config/v1' and config['episode'] == 'ep65'
         and config['purpose'] == 'private-candidate-materials'
         and config['folder_path'] == '韭菜之聲／製作資料包', 'CONFIG_TARGET_INVALID')
    need(isinstance(config['owner_reference'], str) and 1 <= len(config['owner_reference'].strip()) <= 1024,
         'OWNER_REFERENCE_REQUIRED')
    folder = config['folder_id']
    need(isinstance(folder, str) and re.fullmatch(r'[A-Za-z0-9_-]{10,128}', folder), 'FOLDER_ID_INVALID')
    need(config['folder_url'] == 'https://drive.google.com/drive/folders/'+folder, 'FOLDER_URL_MISMATCH')
    need(isinstance(config['remote'], str) and re.fullmatch(r'[A-Za-z][A-Za-z0-9_-]{0,63}', config['remote']),
         'REMOTE_NAME_INVALID')
    safe_path(config['rclone_binary']); safe_path(config['rclone_config'])
    db = config['candidate_database_id']
    if db is not None:
        need(isinstance(db, str) and re.fullmatch(r'[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}', db),
             'CANDIDATE_DATABASE_INVALID')
        need(db != FORMAL_DB, 'FORMAL_DATABASE_FORBIDDEN')
    return config


def config_at(path, expected):
    b = read(path); need(isinstance(expected, str) and SHA.fullmatch(expected) and sha(b) == expected,
                         'CONFIG_SHA_MISMATCH')
    return validate_config(load(b))


def configure(args):
    prefix = 'https://drive.google.com/drive/folders/'
    need(args.folder_url.startswith(prefix), 'FOLDER_URL_INVALID')
    config = validate_config(dict(schema_version='ep65-distribution-config/v1', episode='ep65',
        purpose='private-candidate-materials', folder_path='韭菜之聲／製作資料包',
        folder_id=args.folder_url[len(prefix):], folder_url=args.folder_url,
        owner_reference=args.owner_reference, remote=args.remote, rclone_binary=args.rclone_bin,
        rclone_config=args.rclone_config, candidate_database_id=args.candidate_database_id))
    b = raw(config); created = create_exact(Path(args.output), b)
    return dict(ok=True, status='CONFIGURED' if created else 'CONFIGURED_NOOP', config_sha256=sha(b),
                provider_verified=False, uploaded=False, formal=False)


def proof_module():
    need(HELPER.is_file() and not HELPER.is_symlink(), 'PACKAGE_PROOF_HELPER_MISSING')
    spec = importlib.util.spec_from_file_location('ep65_distribution_proof', HELPER)
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
    return module


def proof_summary(result):
    return {k:v for k,v in result.items() if k not in {'manifest','method_inputs'}}


def members(run, proof):
    doc = load(read(run/'source-manifest.json'))
    names = {'manifest.json','native.json','native-transport.json','source-manifest.json','export-source.py'}
    names.update('sources/'+relative(r['path']) for r in proof['manifest']['files'])
    for entry in [*doc['chunks'],doc['final']]:
        names.update(relative(entry[k]) for k in ('request_path','native_path','transport_path'))
    need(len(names) <= MAX_MEMBERS, 'ARCHIVE_MEMBER_LIMIT')
    return sorted(names)


def verify_bundle(directory, plan, proof):
    digest, size = digest_file(directory/'package.zip')
    need(digest == plan['bundle_sha256'] and size == plan['bundle_bytes'], 'BUNDLE_SHA_MISMATCH')
    rows = plan['files']; need(isinstance(rows, list) and len(rows) <= MAX_MEMBERS, 'ARCHIVE_MEMBER_LIMIT')
    need(all(isinstance(r, dict) and set(r) == {'path','bytes','sha256'} for r in rows), 'ARCHIVE_INVENTORY_INVALID')
    expected = {relative(r['path']):r for r in rows}
    need(len(expected) == len(rows) and list(expected) == sorted(expected), 'ARCHIVE_INVENTORY_INVALID')
    with tempfile.TemporaryDirectory(prefix='ep65-b3-verify-') as tmp:
        root = Path(tmp); total = 0
        with zipfile.ZipFile(directory/'package.zip') as archive:
            entries = archive.infolist()
            need(len(entries) == len(expected) and [i.filename for i in entries] == list(expected), 'ARCHIVE_MEMBERS_DRIFT')
            for item in entries:
                row = expected[item.filename]; total += item.file_size
                need(type(row['bytes']) is int and item.file_size == row['bytes'] and total <= MAX_ARCHIVE
                     and 0 <= item.file_size <= 16*MIB and not item.is_dir()
                     and not stat.S_ISLNK(item.external_attr >> 16), 'ARCHIVE_LIMIT_OR_TYPE')
                target = root/item.filename; target.parent.mkdir(parents=True, exist_ok=True)
                h = hashlib.sha256(); count = 0
                with archive.open(item) as source, target.open('xb') as sink:
                    while b := source.read(MIB):
                        count += len(b); need(count <= row['bytes'], 'ARCHIVE_LIMIT_OR_TYPE'); h.update(b); sink.write(b)
                need(count == row['bytes'] and h.hexdigest() == row['sha256'], 'ARCHIVE_BYTES_DRIFT')
        verified = proof.verify_frozen_run(root, plan['package_sha256'])
        need(proof_summary(verified) == plan['proof'], 'PACKAGE_PROOF_PIN_DRIFT')
        need(members(root, verified) == list(expected), 'ARCHIVE_UNDECLARED_MEMBER')


def verify_prepared(directory, plan_sha, config_sha):
    directory = writable(directory); need(directory.is_dir(), 'PREPARED_DIRECTORY_MISSING')
    need({p.name for p in directory.iterdir()} <= {'plan.json','package.zip','upload-receipt.json'},
         'PREPARED_UNDECLARED_FILE')
    b = read(directory/'plan.json', 4*MIB)
    need(isinstance(plan_sha, str) and SHA.fullmatch(plan_sha) and sha(b) == plan_sha, 'PLAN_SHA_MISMATCH')
    p = load(b); need(isinstance(p, dict) and set(p) == PLAN_KEYS, 'PLAN_SCHEMA_INVALID')
    need(p['schema_version'] == 'ep65-distribution-plan/v1' and p['episode'] == 'ep65'
         and p['status'] == 'PREPARED_NOT_UPLOADED' and p['formal'] is False, 'FORMAL_TARGET_FORBIDDEN')
    need(p['config_sha256'] == config_sha, 'PLAN_CONFIG_DRIFT')
    need(all(isinstance(p[k], str) and SHA.fullmatch(p[k]) for k in
             ('package_sha256','bundle_sha256','tool_sha256')), 'PLAN_HASH_INVALID')
    need(p['tool_sha256'] == sha(read(Path(__file__))), 'TOOL_PIN_DRIFT')
    need(p['remote_name'] == f"ep65-{p['package_sha256']}-{p['bundle_sha256']}.zip", 'REMOTE_PATH_DRIFT')
    verify_bundle(directory, p, proof_module())
    return p


def lock_directory(root):
    fd = os.open(safe_path(root), os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try: fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        os.close(fd); raise ValueError('DISTRIBUTION_BUSY') from None
    return fd


def prepare(args):
    config_at(args.config, args.config_sha)
    run = safe_path(args.package_dir); output = writable(args.output_root)
    need(not output.is_relative_to(run) and not run.is_relative_to(output), 'OUTPUT_OVERLAP')
    proof = proof_module(); result = proof.verify_frozen_run(run, args.package_sha)
    output.mkdir(mode=0o700, parents=False, exist_ok=True)
    fd = lock_directory(output)
    try:
        if any(output.iterdir()):
            p = verify_prepared(output, sha(read(output/'plan.json',4*MIB)), args.config_sha)
            need(p['package_sha256'] == args.package_sha, 'PREPARED_PACKAGE_CONFLICT')
            return dict(ok=True, status='PREPARED_NOOP', uploaded=False, formal=False,
                        plan_sha256=sha(read(output/'plan.json',4*MIB)))
        with tempfile.TemporaryDirectory(prefix='.prepare-', dir=output) as tmp:
            stage = Path(tmp); rows = []; total = 0
            with zipfile.ZipFile(stage/'package.zip', 'x', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
                for name in members(run,result):
                    b = read(run/name, 16*MIB); total += len(b); need(total <= MAX_ARCHIVE, 'ARCHIVE_SIZE_LIMIT')
                    item = zipfile.ZipInfo(name, date_time=(1980,1,1,0,0,0))
                    item.compress_type = zipfile.ZIP_DEFLATED; item.external_attr = 0o100600 << 16
                    archive.writestr(item,b); rows.append(dict(path=name, bytes=len(b), sha256=sha(b)))
            digest, size = digest_file(stage/'package.zip')
            plan = dict(schema_version='ep65-distribution-plan/v1', episode='ep65', status='PREPARED_NOT_UPLOADED',
                        formal=False, config_sha256=args.config_sha, package_sha256=args.package_sha,
                        bundle_sha256=digest, bundle_bytes=size, remote_name=f'ep65-{args.package_sha}-{digest}.zip',
                        files=rows, proof=proof_summary(result), tool_sha256=sha(read(Path(__file__))))
            verify_bundle(stage, plan, proof)
            need(config_at(args.config,args.config_sha), 'CONFIG_SHA_MISMATCH')
            os.rename(stage/'package.zip',output/'package.zip')
            create_exact(output/'plan.json',raw(plan))
        return dict(ok=True, status='PREPARED_NOT_UPLOADED', plan_sha256=sha(raw(plan)), uploaded=False,
                    formal=False, package_sha256=args.package_sha, bundle_sha256=digest, bundle_bytes=size)
    finally: os.close(fd)


class Rclone:
    """Bounded subprocess transport. Provider output never enters error messages."""
    def __init__(self, config):
        self.config = config
        binary = safe_path(config['rclone_binary']); auth = safe_path(config['rclone_config'])
        need(binary.is_file() and os.access(binary,os.X_OK) and auth.is_file(), 'PROVIDER_UNAVAILABLE')
        self.binary_sha256, _ = digest_file(binary, MAX_PROVIDER_BINARY)
        self.env = {k:os.environ[k] for k in ('HOME','PATH','LANG','TZ','SSL_CERT_FILE','SSL_CERT_DIR') if k in os.environ}

    def call(self, args, limit=MIB, timeout=180, digest=False, drive=True):
        c = self.config
        self.verify_identity()
        flags = ['--config',c['rclone_config'],'--ask-password=false','--retries','1','--low-level-retries','1',
                 '--contimeout','15s','--timeout','60s']
        if drive:
            flags += ['--drive-root-folder-id',c['folder_id'],'--drive-skip-shortcuts',
                      '--drive-shared-with-me=false','--drive-trashed-only=false','--drive-env-auth=false']
        process = subprocess.Popen([c['rclone_binary'],*args,*flags],stdin=subprocess.DEVNULL,
                                   stdout=subprocess.PIPE,stderr=subprocess.PIPE,env=self.env,shell=False)
        sel = selectors.DefaultSelector(); result = bytearray(); h = hashlib.sha256(); size = 0; error_size = 0
        sel.register(process.stdout,selectors.EVENT_READ,'out'); sel.register(process.stderr,selectors.EVENT_READ,'err')
        deadline = time.monotonic()+timeout
        try:
            while sel.get_map():
                need(time.monotonic() < deadline, 'PROVIDER_TIMEOUT')
                for key,_ in sel.select(min(0.2,max(0,deadline-time.monotonic()))):
                    b = os.read(key.fileobj.fileno(),65536)
                    if not b: sel.unregister(key.fileobj); continue
                    if key.data == 'err':
                        error_size += len(b); need(error_size <= MIB, 'PROVIDER_OUTPUT_LIMIT')
                    else:
                        size += len(b); need(size <= limit, 'PROVIDER_OUTPUT_LIMIT')
                        if digest: h.update(b)
                        else: result.extend(b)
            need(process.wait(timeout=max(.1,deadline-time.monotonic())) == 0, 'PROVIDER_COMMAND_FAILED')
        finally:
            if process.poll() is None: process.kill()
            process.wait(); sel.close(); process.stdout.close(); process.stderr.close()
        self.verify_identity()
        return (h.hexdigest(),size) if digest else bytes(result)

    def verify_identity(self):
        need(digest_file(Path(self.config['rclone_binary']),MAX_PROVIDER_BINARY)[0] == self.binary_sha256,
             'PROVIDER_BINARY_DRIFT')

    def probe(self):
        version = self.call(['version'],drive=False,limit=65536).decode('utf-8').splitlines()
        need(version and re.fullmatch(r'rclone v[0-9][A-Za-z0-9.+_-]{0,120}',version[0]), 'PROVIDER_VERSION_INVALID')
        self.version = version[0]
        rows = self.call(['listremotes','--long'],drive=False).decode('utf-8').splitlines()
        matches = [r.split() for r in rows if r.split() and r.split()[0] == self.config['remote']+':']
        need(len(matches) == 1 and len(matches[0]) >= 2 and matches[0][1] == 'drive', 'PROVIDER_NOT_CONFIGURED_DRIVE')
        root = load(self.call(['lsjson',self.config['remote']+':','--stat']))
        need(isinstance(root,dict) and root.get('IsDir') is True, 'DRIVE_ROOT_INVALID')
        self.identity = dict(binary_path=self.config['rclone_binary'], binary_sha256=self.binary_sha256,
                             version=self.version, remote_type='drive', remote=self.config['remote'],
                             config_path=self.config['rclone_config'], identity_attested=False)

    def lookup(self, name):
        rows = load(self.call(['lsjson',self.config['remote']+':','--files-only','--max-depth','1','--include','/'+name]))
        need(isinstance(rows,list) and len(rows) <= 1, 'REMOTE_DUPLICATE_OR_INVALID')
        if not rows: return None
        row = rows[0]
        need(isinstance(row,dict) and row.get('Name') == name and row.get('Path') == name
             and row.get('IsDir') is False and isinstance(row.get('ID'),str)
             and re.fullmatch(r'[A-Za-z0-9_-]{5,256}',row['ID'])
             and row.get('MimeType') != 'application/vnd.google-apps.shortcut', 'REMOTE_METADATA_INVALID')
        return row

    def verify_remote(self, plan, row):
        need(type(row.get('Size')) is int and row['Size'] == plan['bundle_bytes'], 'REMOTE_BYTES_CONFLICT')
        digest,size = self.call(['cat',self.config['remote']+':'+plan['remote_name']],
                                limit=plan['bundle_bytes']+1,timeout=600,digest=True)
        need(size == plan['bundle_bytes'] and digest == plan['bundle_sha256'], 'REMOTE_SHA_CONFLICT')
        return digest


def upload(args):
    boundary = getattr(args,'evidence_boundary','unverified')
    need(boundary in {'synthetic','unverified'}, 'LIVE_PROVIDER_ATTESTATION_REQUIRED')
    c = config_at(args.config,args.config_sha); directory = writable(args.prepared_dir)
    need(directory.is_dir(), 'PREPARED_DIRECTORY_MISSING')
    fd = lock_directory(directory)
    mutation_attempted = False
    try:
        plan = verify_prepared(directory,args.plan_sha,args.config_sha)
        provider = Rclone(c); provider.probe()
        row = provider.lookup(plan['remote_name']); existed = row is not None
        if row: provider.verify_remote(plan,row)
        else:
            # Recheck local bytes immediately before the only remote mutation.
            need(digest_file(directory/'package.zip') == (plan['bundle_sha256'],plan['bundle_bytes']), 'BUNDLE_SHA_MISMATCH')
            config_at(args.config,args.config_sha)
            mutation_attempted = True
            provider.call(['copyto',str(directory/'package.zip'),c['remote']+':'+plan['remote_name'],
                           '--immutable','--checksum'],timeout=600)
            row = provider.lookup(plan['remote_name']); need(row is not None, 'REMOTE_FILE_MISSING_AFTER_COPY')
            provider.verify_remote(plan,row)
        after = provider.lookup(plan['remote_name']); need(after == row, 'REMOTE_METADATA_DRIFT')
        # Network I/O opens a drift window for the plan, helper and template too.
        # Revalidate the entire package before publishing a success receipt.
        verify_prepared(directory,args.plan_sha,args.config_sha)
        config_at(args.config,args.config_sha)
        provider.verify_identity()
        result = dict(ok=True, status=('SYNTHETIC_' if boundary == 'synthetic' else 'UNATTESTED_')+('REMOTE_VERIFIED_NOOP' if existed else 'UPLOADED_VERIFIED'), uploaded=False if boundary == 'synthetic' else None,
            simulated_uploaded=boundary == 'synthetic',live_verified=False,provider=provider.identity,
            formal=False, notion_applied=False, package_sha256=plan['package_sha256'], plan_sha256=args.plan_sha,
            config_sha256=args.config_sha, bundle_sha256=plan['bundle_sha256'], bundle_bytes=plan['bundle_bytes'],
            file_id=row['ID'], file_url=None, folder_url=c['folder_url'],
            verified_by='full remote download SHA256 and exact bytes',
            evidence_boundary=boundary, integrity_boundary='configured executable readback only; provider identity and credentials unattested; single writer, no WORM guarantee')
        receipt = directory/'upload-receipt.json'
        if receipt.exists():
            old = load(read(receipt))
            for key in ('plan_sha256','config_sha256','package_sha256','bundle_sha256','file_id','provider','evidence_boundary'):
                need(old.get(key) == result[key], 'EXISTING_RECEIPT_CONFLICT')
        else:
            create_exact(receipt,raw({**result,'verified_at':datetime.datetime.now().astimezone().strftime('%Y-%m-%d(%a) %H:%M:%S %z')}))
        return result
    except Exception as error:
        # A failed copy may still have reached Drive. Report uncertainty rather
        # than asserting that no file was uploaded; the next run reads it back.
        error.remote_write_may_have_occurred = mutation_attempted
        raise
    finally: os.close(fd)


def notion_config(args):
    config = config_at(args.config,args.config_sha)
    need(config['candidate_database_id'] is not None, 'CANDIDATE_DATABASE_NOT_CONFIGURED')
    return dict(ok=True, applied=False, formal=False, config_sha256=args.config_sha,
                operator_patch={'writer':{'candidateDatabaseId':config['candidate_database_id']}},
                writer='existing P3 ep65-flow.mjs / syncRecordingNotion only')


def main():
    parser = argparse.ArgumentParser(description=__doc__,allow_abbrev=False)
    commands = parser.add_subparsers(dest='command',required=True)
    p = commands.add_parser('configure',allow_abbrev=False)
    for flag in ('output','remote','folder-url','owner-reference','rclone-bin','rclone-config'):
        p.add_argument('--'+flag,required=True)
    p.add_argument('--candidate-database-id')
    for name in ('prepare','upload','notion-config'):
        p = commands.add_parser(name,allow_abbrev=False)
        p.add_argument('--config',required=True); p.add_argument('--config-sha',required=True)
        if name == 'prepare':
            for flag in ('package-dir','package-sha','output-root'):p.add_argument('--'+flag,required=True)
        elif name == 'upload':
            for flag in ('prepared-dir','plan-sha'):p.add_argument('--'+flag,required=True)
            p.add_argument('--evidence-boundary',choices=['synthetic','unverified'],default='unverified')
    args = parser.parse_args()
    try:
        result = {'configure':configure,'prepare':prepare,'upload':upload,'notion-config':notion_config}[args.command](args)
        print(raw(result).decode(),end=''); return 0
    except (ValueError,OSError,KeyError,TypeError,AttributeError,RecursionError,zipfile.BadZipFile,
            RuntimeError,subprocess.SubprocessError) as error:
        code = str(error) if isinstance(error,ValueError) and re.fullmatch(r'[A-Z][A-Z0-9_]+',str(error)) else 'DISTRIBUTION_INPUT_OR_PROVIDER_INVALID'
        uncertain = getattr(error,'remote_write_may_have_occurred',False)
        print(raw(dict(ok=False,error=code,uploaded=None if uncertain else False,formal=False,
                       notion_applied=False,verified=False,remote_write_may_have_occurred=uncertain)).decode(),end=''); return 2


if __name__ == '__main__': raise SystemExit(main())
