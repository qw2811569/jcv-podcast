#!/usr/bin/env python3
"""Local-only owner folder URL bootstrap for the existing EP65 delivery config.

Operator supplies host-local provider paths. This does not execute the provider,
read credentials, attest identity/privacy, upload, or certify app ingestion.
"""
import argparse
import importlib.util
import os
from pathlib import Path
import re
from types import SimpleNamespace
from urllib.parse import parse_qsl, urlsplit

P = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('ep65_bootstrap_distribution', P/'ep65-distribution.py')
d = importlib.util.module_from_spec(spec); spec.loader.exec_module(d)


def folder_url(value):
    d.need(isinstance(value, str) and 0 < len(value) <= 2048
           and not any(ord(c) <= 32 or ord(c) == 127 for c in value), 'FOLDER_URL_INVALID')
    try:
        parsed = urlsplit(value)
        d.need(parsed.scheme == 'https' and parsed.netloc == 'drive.google.com'
               and not parsed.fragment, 'FOLDER_URL_INVALID')
        match = re.fullmatch(r'/drive/(?:u/[0-9]{1,3}/)?folders/([A-Za-z0-9_-]{10,128})', parsed.path)
        d.need(match is not None, 'FOLDER_URL_INVALID')
        query = parse_qsl(parsed.query, keep_blank_values=True, strict_parsing=True)
        d.need(not query or (len(query) == 1 and query[0][0] == 'usp'
                            and query[0][1] in {'sharing', 'drive_link'}), 'FOLDER_URL_INVALID')
    except ValueError:
        raise ValueError('FOLDER_URL_INVALID') from None
    return 'https://drive.google.com/drive/folders/'+match[1]


def configure(args):
    canonical = folder_url(args.folder_url)
    binary = d.safe_path(args.rclone_bin); auth = d.safe_path(args.rclone_config)
    d.need(binary.is_file() and os.access(binary, os.X_OK) and auth.is_file(), 'PROVIDER_UNAVAILABLE')
    result = d.configure(SimpleNamespace(output=args.output, folder_url=canonical, remote=args.remote,
        owner_reference=args.owner_reference, rclone_bin=str(binary), rclone_config=str(auth),
        candidate_database_id=args.candidate_database_id))
    return {**result, 'provider_files_present': True, 'provider_executed': False,
            'live_verified': False, 'app_read_verified': False,
            'evidence_boundary': 'local_config_only_provider_and_folder_unattested'}


class Parser(argparse.ArgumentParser):
    def error(self, message):
        raise ValueError('BOOTSTRAP_ARGUMENTS_INVALID')


def main():
    parser = Parser(description=__doc__, allow_abbrev=False)
    for flag in ('folder-url', 'output', 'remote', 'rclone-bin', 'rclone-config'):
        parser.add_argument('--'+flag, required=True)
    parser.add_argument('--owner-reference', default='OWNER-DECISIONS.md: private Drive fixed folder')
    parser.add_argument('--candidate-database-id')
    try:
        print(d.raw(configure(parser.parse_args())).decode(), end=''); return 0
    except (ValueError, OSError, TypeError, AttributeError) as error:
        code = str(error) if isinstance(error, ValueError) and re.fullmatch(r'[A-Z][A-Z0-9_]+', str(error)) else 'BOOTSTRAP_INPUT_INVALID'
        print(d.raw(dict(ok=False, error=code, uploaded=False, formal=False, provider_verified=False,
                         provider_executed=False, live_verified=False, app_read_verified=False)).decode(), end='')
        return 2


if __name__ == '__main__':
    raise SystemExit(main())
