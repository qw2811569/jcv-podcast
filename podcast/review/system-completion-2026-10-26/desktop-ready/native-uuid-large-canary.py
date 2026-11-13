#!/usr/bin/env python3
"""Named, single-attempt technical bridge probe in the original Desktop CSE."""
import argparse
import datetime
import hashlib
import json
import os
import re
import stat
import urllib.error
import urllib.request
import uuid
from pathlib import Path

HERE = Path(__file__).resolve().parent
DEST = HERE / 'native-uuid-large-canary-20261027'
CSE = 'cse_018F8YnQM393vnvF5npzqFeN'
LOCAL_SESSION = '3233672d-c071-5353-afee-f01f6ba9abb8'
BASE = 'https://api.anthropic.com'
MOUNT = '/mnt/user-data/attachments/' + LOCAL_SESSION
NONCE = 'native32m-7d64c1ab'


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def stamp():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def save(name, value):
    with (DEST / name).open('x', encoding='utf-8') as out:
        json.dump(value, out, ensure_ascii=False, indent=2)
        out.write('\n')


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def request(method, route, data=None, content_type=None):
    credentials = json.loads(Path('/home/chenkuichen/.claude/.credentials.json').read_bytes())
    token = credentials['claudeAiOauth']['accessToken']
    headers = {'Authorization': 'Bearer ' + token, 'User-Agent': 'claude-code/2.1.309',
               'anthropic-version': '2023-06-01', 'anthropic-client-platform': 'claude_code_cli'}
    if data is not None:
        headers['Content-Length'] = str(len(data))
        headers['Content-Type'] = content_type
    req = urllib.request.Request(BASE + route, data=data, headers=headers, method=method)
    del token, credentials, headers
    try:
        with urllib.request.build_opener(NoRedirect()).open(req, timeout=35) as response:
            return response.status, response.read()
    except urllib.error.HTTPError as error:
        raw = error.read()
        return error.code, raw


VERIFIER = r'''import os, sys, stat, hashlib, json
EXPECTED_MOUNT = '/mnt/user-data/attachments/3233672d-c071-5353-afee-f01f6ba9abb8'
NONCE = 'native32m-7d64c1ab'
def closed(pairs):
    out = {}
    for k, v in pairs:
        if k in out: raise ValueError('duplicate key')
        out[k] = v
    return out
def stable(s):
    return (s.st_dev,s.st_ino,s.st_mode,s.st_nlink,s.st_size,s.st_mtime_ns,s.st_ctime_ns)
def read_safe(path, cap):
    if not path.startswith(EXPECTED_MOUNT + '/') or '/' in path[len(EXPECTED_MOUNT)+1:]:
        raise ValueError('outside fixed actual attachment root')
    components = path.split('/')[1:]
    dirs = [os.open('/', os.O_RDONLY|os.O_DIRECTORY)]
    leaves = []
    try:
        for component in components[:-1]:
            d = os.open(component, os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW|os.O_NONBLOCK, dir_fd=dirs[-1])
            dirs.append(d)
            leaves.append(component)
        fd = os.open(components[-1], os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK, dir_fd=dirs[-1])
        try:
            before=os.fstat(fd)
            if not stat.S_ISREG(before.st_mode) or before.st_nlink != 1 or not 0 <= before.st_size <= cap:
                raise ValueError('unsafe file')
            chunks=[]
            while True:
                block=os.read(fd, min(1048576,cap+1-sum(map(len,chunks))))
                if not block: break
                chunks.append(block)
                if sum(map(len,chunks)) > cap: raise ValueError('cap')
            after=os.fstat(fd)
            named=os.stat(components[-1],dir_fd=dirs[-1],follow_symlinks=False)
            if stable(before)!=stable(after) or stable(after)!=stable(named): raise ValueError('leaf drift')
            for i,component in enumerate(leaves):
                named_dir=os.stat(component,dir_fd=dirs[i],follow_symlinks=False)
                own=os.fstat(dirs[i+1])
                if not stat.S_ISDIR(named_dir.st_mode) or (named_dir.st_dev,named_dir.st_ino)!=(own.st_dev,own.st_ino):
                    raise ValueError('ancestor drift')
            raw=b''.join(chunks)
            if len(raw)!=before.st_size: raise ValueError('short read')
            return raw,{'path':path,'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest(),
                        'dev':before.st_dev,'ino':before.st_ino,'regular':True,'nlink':before.st_nlink}
        finally: os.close(fd)
    finally:
        for d in reversed(dirs): os.close(d)
manifest_raw, manifest_witness = read_safe(sys.argv[1],16384)
if hashlib.sha256(manifest_raw).hexdigest()!=sys.argv[2]: raise ValueError('manifest hash')
m=json.loads(manifest_raw,object_pairs_hook=closed)
if set(m)!={'schema','nonce','native_cse','local_session','phase','whole_bytes','whole_sha256','parts'}:
    raise ValueError('manifest keys')
if (m['schema'],m['nonce'],m['native_cse'],m['local_session'],m['phase'],m['whole_bytes']) != (
    'native-uuid-fragment-canary/v1',NONCE,'cse_018F8YnQM393vnvF5npzqFeN',
    '3233672d-c071-5353-afee-f01f6ba9abb8','technical-only',33554432): raise ValueError('manifest binding')
if len(m['parts'])!=2: raise ValueError('part count')
whole=hashlib.sha256(); witnesses=[]; seen=set()
for index,p in enumerate(m['parts']):
    if set(p)!={'index','file_uuid','file_name','bytes','sha256'} or type(p['index']) is not int or p['index']!=index:
        raise ValueError('part keys/order')
    import re
    if not re.fullmatch(r'[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}',p['file_uuid']):
        raise ValueError('UUID')
    if p['file_uuid'] in seen or p['file_name']!='jcv-native32m-7d64c1ab-part'+str(index)+'.bin' or p['bytes']!=16777216:
        raise ValueError('part identity')
    seen.add(p['file_uuid'])
    path=EXPECTED_MOUNT+'/'+p['file_uuid'][:8]+'-'+p['file_name']
    raw,w=read_safe(path,16777216)
    if len(raw)!=p['bytes'] or w['sha256']!=p['sha256']: raise ValueError('part mismatch')
    whole.update(raw);witnesses.append({'index':index,'file_uuid':p['file_uuid'],**w})
if whole.hexdigest()!=m['whole_sha256']: raise ValueError('whole hash')
print(json.dumps({'status':'PASS_WHOLE_32MIB_NATIVE_UUID_BYTES','nonce':NONCE,
    'whole_bytes':33554432,'whole_sha256':whole.hexdigest(),'manifest':manifest_witness,'parts':witnesses,
    'archive_extraction_tested':False,'podcast_product_or_manufacturing_acceptance':False},ensure_ascii=False))
'''


def upload_file(path):
    raw = path.read_bytes()
    assert len(raw) <= 16777216 and re.fullmatch(r'[a-zA-Z0-9._-]+', path.name)
    attempt = path.name + '.upload-intent.json'
    save(attempt, {'at_utc': stamp(), 'path': str(path), 'bytes': len(raw), 'sha256': sha(raw),
                   'post_cap': 1, 'known_uuid_get_cap': 1, 'unknown_no_retry': True})
    boundary = '----FormBoundary' + uuid.uuid4().hex
    head = ('--' + boundary + '\r\nContent-Disposition: form-data; name="file"; filename="' + path.name +
            '"\r\nContent-Type: application/octet-stream\r\n\r\n').encode()
    body = head + raw + ('\r\n--' + boundary + '--\r\n').encode()
    code, reply = request('POST', '/api/oauth/file_upload', body, 'multipart/form-data; boundary=' + boundary)
    save(path.name + '.upload-http.json', {'http': code, 'response_bytes': len(reply), 'response_sha256': sha(reply)})
    if code != 201:
        raise RuntimeError('UPLOAD_NOT_201_NO_RETRY')
    identifier = json.loads(reply)['file_uuid']
    uuid.UUID(identifier)
    assert re.fullmatch(r'[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', identifier)
    code, result = request('GET', '/api/oauth/files/' + identifier + '/content')
    save(path.name + '.known-uuid-readback.json', {'http': code, 'file_uuid': identifier, 'bytes': len(result),
        'sha256': sha(result), 'whole_bytes_equal': result == raw})
    if code != 200 or result != raw:
        raise RuntimeError('UPLOAD_READBACK_NOT_EXACT_NO_RETRY')
    return {'file_uuid': identifier, 'file_name': path.name, 'is_image': False,
            'sha256': sha(raw), 'file_size': len(raw)}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('mode', choices=['prepare', 'upload', 'ingress'])
    args = parser.parse_args()
    if args.mode == 'prepare':
        DEST.mkdir(mode=0o700)
        raw = os.urandom(33554432)
        for i in range(2):
            (DEST / ('jcv-native32m-7d64c1ab-part' + str(i) + '.bin')).write_bytes(raw[i*16777216:(i+1)*16777216])
        (DEST / 'jcv-native32m-7d64c1ab-verifier.py').write_text(VERIFIER)
        save('00-root-prepared.json', {'at_utc': stamp(), 'nonce': NONCE, 'native_cse': CSE,
            'bytes': len(raw), 'sha256': sha(raw), 'parts': 2, 'part_bytes': 16777216,
            'verifier_bytes': len(VERIFIER.encode()), 'verifier_sha256': sha(VERIFIER.encode()),
            'technical_only': True, 'archive_extraction_tested': False, 'api_calls': 0,
            'one_upload_each': 4, 'known_uuid_reads_each': 4, 'ingress': 1, 'ordinary_original_query': 1,
            'source_product_suite_executions': 0, 'root_GO_required_before_upload': True})
        print('PREPARED_32MIB_TECHNICAL_ONLY_NO_API')
        return
    assert (DEST / '01-root-go.json').is_file(), 'Root must seal GO first'
    if args.mode == 'upload':
        first = json.loads((DEST / '00-root-prepared.json').read_text())
        attachments = [upload_file(DEST / ('jcv-native32m-7d64c1ab-part' + str(i) + '.bin')) for i in range(2)]
        manifest = {'schema': 'native-uuid-fragment-canary/v1', 'nonce': NONCE, 'native_cse': CSE,
            'local_session': LOCAL_SESSION, 'phase': 'technical-only', 'whole_bytes': first['bytes'],
            'whole_sha256': first['sha256'], 'parts': [{'index': i, 'file_uuid': a['file_uuid'],
            'file_name': a['file_name'], 'bytes': a['file_size'], 'sha256': a['sha256']} for i,a in enumerate(attachments)]}
        manifest_path = DEST / 'jcv-native32m-7d64c1ab-manifest.json'
        with manifest_path.open('x') as out:
            out.write(json.dumps(manifest, ensure_ascii=False, separators=(',', ':')) + '\n')
        attachments.append(upload_file(manifest_path))
        attachments.append(upload_file(DEST / 'jcv-native32m-7d64c1ab-verifier.py'))
        save('02-upload-complete.json', {'at_utc': stamp(), 'attachments': attachments, 'native_cse': CSE,
            'no_model_or_ingress_yet': True})
        print('FOUR_NATIVE_UPLOADS_AND_WHOLE_READBACKS_COMPLETE')
        return
    uploads = json.loads((DEST / '02-upload-complete.json').read_text())
    event = {'uuid': str(uuid.uuid4()), 'session_id': CSE, 'type': 'user', 'parent_tool_use_id': None,
        'message': {'role': 'user', 'content': 'Root技術附件接件 ' + NONCE + '；shouldQuery=false，暫不製稿或執行附件；等待下一則固定驗證指令。'},
        'shouldQuery': False, 'file_attachments': uploads['attachments']}
    save('03-ingress-intent-and-event.json', {'at_utc': stamp(), 'event': event, 'post_cap': 1,
         'unknown_no_resend': True, 'no_impersonation_or_new_session': True})
    code, reply = request('POST', '/v1/code/sessions/' + CSE + '/events',
        json.dumps({'events': [{'payload': event}]}, ensure_ascii=False).encode(), 'application/json')
    try:
        response = json.loads(reply)
        safe = [{k: row[k] for k in ('sequence_num', 'duplicate', 'uuid') if k in row}
                for row in response.get('results', [])] if isinstance(response, dict) else None
    except ValueError:
        safe = None
    save('04-ingress-response.json', {'at_utc': stamp(), 'http': code, 'response_bytes': len(reply),
        'response_sha256': sha(reply), 'results': safe, 'ACK_only_not_materialization': True})
    print(json.dumps({'http': code, 'results': safe, 'no_retry': True}))


if __name__ == '__main__':
    main()
