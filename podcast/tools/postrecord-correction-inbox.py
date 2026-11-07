#!/usr/bin/env python3
"""Closed Bridge boundary: read waiting packets, create only a job's proposal inbox.

The Bridge caller never selects a filesystem path or changes worker state. This
module does not import a model, Drive, Notion or the transcription runtime.
"""
import base64
from datetime import datetime, timezone
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import socket
import sys
import tempfile
import urllib.request

ROOT = Path('/home/chenkuichen/app/jcv-podcast/podcast')
MAX_BYTES = 1024 * 1024


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def regular(root, relative):
    if not isinstance(relative, str) or not relative or any(p in ('', '.', '..') for p in relative.split('/')) or relative.startswith('/'):
        raise ValueError('EXCHANGE_PATH')
    current = root
    for part in relative.split('/'):
        current /= part
        if current.is_symlink():
            raise ValueError('EXCHANGE_SYMLINK')
    return current


def read(file):
    with file.open('rb') as stream:
        raw = stream.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError('EXCHANGE_SIZE')
    return raw


def identity(raw):
    return {'sha256':sha(raw), 'bytes':len(raw)}


def create(file, raw):
    # Link a fully fsynced inode into place: readers never observe partial bytes.
    fd, temp = tempfile.mkstemp(prefix='.sealed-', dir=file.parent)
    try:
        with os.fdopen(fd, 'wb') as stream:
            stream.write(raw); stream.flush(); os.fsync(stream.fileno())
        os.link(temp, file, follow_symlinks=False)
        directory = os.open(file.parent, os.O_RDONLY | os.O_DIRECTORY)
        try: os.fsync(directory)
        finally: os.close(directory)
    finally:
        os.unlink(temp)


def exchange(root, request, *, now=None):
    action = request.get('action')
    if action not in ('list', 'receipt', 'deliver'):
        raise ValueError('EXCHANGE_ACTION')
    jobs = regular(root, 'data/postrecord-jobs')
    if action == 'list':
        packets = []
        total = 0
        if not jobs.exists(): return {'jobs':packets}
        for job in sorted(jobs.iterdir()):
            if not re.fullmatch(r'ep[1-9]\d*', job.name): continue
            regular(jobs, job.name)
            state_file = regular(job, 'state.json')
            if not state_file.is_file(): continue
            state = json.loads(read(state_file))
            info = state.get('correction_exchange')
            if state.get('status') != 'WAITING_CORRECTION' or not info: continue
            packet = {'exchange':info,'files':{}}
            for name, expected in info['files'].items():
                if name not in ('request.json','input.txt','instructions.txt'):
                    raise ValueError('EXCHANGE_FILE_ALLOWLIST')
                raw = read(regular(job, info['directory']+'/'+name))
                if identity(raw) != expected: raise ValueError('EXCHANGE_SOURCE_CHANGED')
                packet['files'][name] = base64.b64encode(raw).decode()
            size = len(json.dumps(packet).encode())
            if packets and total+size > 12*MAX_BYTES: break
            packets.append(packet); total += size
            if len(packets) >= 10: break
        return {'jobs':packets}
    episode = request.get('episode', '')
    if not re.fullmatch(r'ep[1-9]\d*', episode): raise ValueError('EXCHANGE_EPISODE')
    job = regular(jobs, episode)
    fd = os.open(regular(job,'worker.lock'), os.O_RDWR | os.O_NOFOLLOW, 0o600)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX)
        state = json.loads(read(regular(job,'state.json')))
        info = state.get('correction_exchange', {})
        if info.get('request_id') != request.get('request_id') or info.get('episode') != episode:
            raise ValueError('EXCHANGE_BINDING')
        # Inbox path is derived independently of the remote caller and persisted state.
        generation = state.get('generation', '')
        if not re.fullmatch(r'[a-f0-9]{64}', generation) or info.get('generation') != generation or info.get('inbox') != generation+'/correction-inbox':
            raise ValueError('EXCHANGE_GENERATION')
        if action == 'receipt':
            inbox = regular(job,generation+'/correction-inbox')
            file = regular(inbox,'receipt.json')
            if not file.exists(): return {'status':'NO_RECEIPT','request_id':info['request_id']}
            receipt = json.loads(read(file))
            if receipt.get('request_id') != info['request_id'] or receipt.get('proposal') != identity(read(regular(inbox,'proposal.json'))):
                raise ValueError('EXCHANGE_RECEIPT_CHANGED')
            return receipt
        raw = base64.b64decode(request.get('base64',''), validate=True)
        if not raw or len(raw) > MAX_BYTES or sha(raw) != request.get('sha256'):
            raise ValueError('EXCHANGE_PROPOSAL_BYTES')
        inbox = regular(job, generation+'/correction-inbox')
        proposal = regular(inbox, 'proposal.json')
        receipt_file = regular(inbox, 'receipt.json')
        receipt = {'schema':'postrecord-proposal-receipt/v1','episode':episode,
            'request_id':info['request_id'],'proposal':identity(raw)}
        # A lost ack can be reconciled by replaying exact bytes; never replace a file.
        if receipt_file.exists():
            existing=json.loads(read(receipt_file))
            if any(existing.get(k) != value for k,value in receipt.items()) or read(proposal) != raw:
                raise ValueError('EXCHANGE_CONFLICT')
            return existing
        if state.get('status') != 'WAITING_CORRECTION':
            raise ValueError('EXCHANGE_NOT_WAITING')
        inbox.mkdir(mode=0o700, exist_ok=True)
        if proposal.exists():
            if read(proposal) != raw: raise ValueError('EXCHANGE_CONFLICT')
        else:
            create(proposal, raw)
        receipt['received_at']=(now or datetime.now(timezone.utc)).isoformat()
        create(receipt_file, (json.dumps(receipt, sort_keys=True)+'\n').encode())
        return receipt
    finally:
        os.close(fd)


def verify_host():
    expected = {'instance/name':'jcv-dev','project/project-id':'jcv-dev-joyce-20260605',
        'instance/id':'6713727124463636319'}
    if socket.gethostname().split('.')[0] != 'jcv-dev': raise ValueError('FORMAL_HOST_REQUIRED')
    for key, value in expected.items():
        req = urllib.request.Request('http://metadata.google.internal/computeMetadata/v1/'+key,headers={'Metadata-Flavor':'Google'})
        with urllib.request.urlopen(req,timeout=6) as response:
            if response.read().decode() != value: raise ValueError('FORMAL_IDENTITY_MISMATCH')


if __name__ == '__main__':
    try:
        verify_host()
        request = sys.stdin.buffer.read(2*MAX_BYTES)
        if len(request) >= 2*MAX_BYTES: raise ValueError('EXCHANGE_REQUEST_SIZE')
        print(json.dumps(exchange(ROOT,json.loads(request))))
    except Exception:
        print('EXCHANGE_FAILED',file=sys.stderr)
        sys.exit(2)
