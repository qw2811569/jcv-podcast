#!/usr/bin/env python3
"""Deliver exact EP65 reading attachments through the existing bounded transport.

Transport readback alone does not attest a live Drive account or app ingestion.
"""
import argparse
import datetime
import importlib.util
import json
import os
from pathlib import Path
import re

P = Path(__file__).resolve().parent

def module(name, filename):
    spec = importlib.util.spec_from_file_location(name, P/filename)
    value = importlib.util.module_from_spec(spec); spec.loader.exec_module(value)
    return value

d = module('ep65_delivery_distribution', 'ep65-distribution.py')
r = module('ep65_delivery_reading', 'ep65-app-reading.py')
TOOL_FILES = ['ep65-reading-delivery.py', 'ep65-distribution.py', 'ep65-app-reading.py', 'ep65-package-proof.py']


def build(args):
    d.config_at(args.config, args.config_sha)
    run = d.safe_path(args.package_dir); reading = d.safe_path(args.reading_dir)
    output = d.writable(args.output_root)
    for source in (run, reading):
        d.need(not output.is_relative_to(source) and not source.is_relative_to(output), 'OUTPUT_OVERLAP')
    r.verify(run, args.package_sha, reading)
    manifest_bytes = d.read(reading/'reading-manifest.json', 4*d.MIB)
    manifest = d.load(manifest_bytes)
    rows = []
    for name in sorted([x['path'] for x in manifest['documents']]+['reading-manifest.json']):
        d.relative(name); d.need('/' not in name, 'READING_DOCUMENT_PATH_INVALID')
        blob = d.read(reading/name, 16*d.MIB)
        rows.append(dict(path=name, bytes=len(blob), sha256=d.sha(blob),
                         remote_name=f'ep65-{args.package_sha}-{d.sha(blob)}-{name}'))
    return dict(schema='ep65-reading-delivery/1', episode='ep65',
                status='PREPARED_NOT_UPLOADED', formal=False, package_sha256=args.package_sha,
                config_sha256=args.config_sha, reading_manifest_sha256=d.sha(manifest_bytes),
                tools={name:d.sha(d.read(P/name)) for name in TOOL_FILES}, files=rows)


def check_output(output):
    d.need(output.is_dir(), 'DELIVERY_DIRECTORY_MISSING')
    d.need(set(x.name for x in output.iterdir()) <= {'delivery-plan.json', 'delivery-receipt.json'},
           'DELIVERY_INVENTORY_DRIFT')


def prepare(args):
    plan = build(args); output = d.writable(args.output_root)
    output.mkdir(mode=0o700, parents=False, exist_ok=True)
    fd = d.lock_directory(output)
    try:
        check_output(output)
        d.need(not (output/'delivery-receipt.json').exists() or (output/'delivery-plan.json').exists(),
               'DELIVERY_PLAN_MISSING')
        d.create_exact(output/'delivery-plan.json', d.raw(plan))
        return dict(ok=True, status='PREPARED_NOT_UPLOADED', plan_sha256=d.sha(d.raw(plan)),
                    package_sha256=args.package_sha, files=len(plan['files']), uploaded=False,
                    formal=False, app_read_verified=False)
    finally:
        os.close(fd)


def verified_plan(args):
    plan = build(args); output = d.writable(args.output_root); check_output(output)
    blob = d.read(output/'delivery-plan.json', 4*d.MIB)
    d.need(isinstance(args.plan_sha,str) and d.SHA.fullmatch(args.plan_sha)
           and d.sha(blob) == args.plan_sha, 'DELIVERY_PLAN_SHA_MISMATCH')
    d.need(d.load(blob) == plan and blob == d.raw(plan), 'DELIVERY_PLAN_DRIFT')
    return plan


def upload(args):
    boundary = args.evidence_boundary
    d.need(boundary in {'synthetic', 'unverified'}, 'LIVE_PROVIDER_ATTESTATION_REQUIRED')
    output = d.writable(args.output_root)
    # Verify input and any prior receipt before provider initialization or mutation.
    plan = verified_plan(args); fd = d.lock_directory(output); mutation_attempted = False
    try:
        old_path = output/'delivery-receipt.json'; old = None
        if old_path.exists():
            old = d.load(d.read(old_path, 4*d.MIB))
            d.need(old.get('plan_sha256') == args.plan_sha and old.get('config_sha256') == args.config_sha
                   and old.get('evidence_boundary') == boundary, 'EXISTING_RECEIPT_CONFLICT')
        provider = d.Rclone(d.config_at(args.config,args.config_sha)); provider.probe()
        files = []
        for item in plan['files']:
            verified_plan(args)
            local = d.safe_path(Path(args.reading_dir)/item['path'])
            mapping = dict(bundle_sha256=item['sha256'], bundle_bytes=item['bytes'], remote_name=item['remote_name'])
            row = provider.lookup(item['remote_name'])
            if row is None:
                d.need(d.digest_file(local,16*d.MIB) == (item['sha256'],item['bytes']), 'READING_BYTES_DRIFT')
                mutation_attempted = True
                provider.call(['copyto',str(local),provider.config['remote']+':'+item['remote_name'],
                               '--immutable','--checksum'],timeout=600)
                row = provider.lookup(item['remote_name'])
                d.need(row is not None, 'REMOTE_FILE_MISSING_AFTER_COPY')
            provider.verify_remote(mapping,row)
            d.need(provider.lookup(item['remote_name']) == row, 'REMOTE_METADATA_DRIFT')
            files.append({**item,'file_id':row['ID'],'file_url':None})
        # A later transfer may change an earlier remote file. Read the complete
        # attachment set again before issuing its single success receipt.
        for item in files:
            row = provider.lookup(item['remote_name'])
            d.need(row is not None and row['ID'] == item['file_id'], 'REMOTE_METADATA_DRIFT')
            provider.verify_remote(dict(bundle_sha256=item['sha256'],bundle_bytes=item['bytes'],
                                        remote_name=item['remote_name']),row)
        verified_plan(args); provider.verify_identity()
        result = dict(ok=True, status='SYNTHETIC_FILES_VERIFIED' if boundary == 'synthetic' else 'UNATTESTED_FILES_VERIFIED',
                      package_sha256=args.package_sha, reading_manifest_sha256=plan['reading_manifest_sha256'],
                      plan_sha256=args.plan_sha, config_sha256=args.config_sha, files=files, provider=provider.identity,
                      uploaded=False if boundary == 'synthetic' else None, simulated_uploaded=boundary == 'synthetic',
                      live_verified=False, app_read_verified=False, formal=False, evidence_boundary=boundary,
                      folder_url=provider.config['folder_url'],
                      integrity_boundary='Full per-file configured executable readback only; live identity and app reading unattested.')
        if old is not None:
            d.need({k:v for k,v in old.items() if k != 'verified_at'} == result, 'EXISTING_RECEIPT_CONFLICT')
        else:
            d.create_exact(old_path,d.raw({**result,'verified_at':datetime.datetime.now().astimezone().strftime('%Y-%m-%d(%a) %H:%M:%S %z')}))
        return result
    except Exception as error:
        error.remote_write_may_have_occurred = mutation_attempted
        raise
    finally:
        os.close(fd)


def main():
    parser=argparse.ArgumentParser(description=__doc__,allow_abbrev=False)
    parser.add_argument('command',choices=['prepare','upload'])
    for flag in ['config','config-sha','package-dir','package-sha','reading-dir','output-root']:
        parser.add_argument('--'+flag,required=True)
    parser.add_argument('--plan-sha')
    parser.add_argument('--evidence-boundary',choices=['synthetic','unverified'],default='unverified')
    args=parser.parse_args()
    try:
        result=prepare(args) if args.command == 'prepare' else upload(args)
        print(d.raw(result).decode(),end='');return 0
    except (ValueError,OSError,KeyError,TypeError,AttributeError) as error:
        code=str(error) if isinstance(error,ValueError) and re.fullmatch('[A-Z][A-Z0-9_]+',str(error)) else 'DELIVERY_INPUT_OR_PROVIDER_INVALID'
        uncertain=getattr(error,'remote_write_may_have_occurred',False)
        print(d.raw(dict(ok=False,error=code,uploaded=None if uncertain else False,formal=False,
                         live_verified=False,app_read_verified=False,remote_write_may_have_occurred=uncertain)).decode(),end='');return 2
if __name__=='__main__':raise SystemExit(main())
