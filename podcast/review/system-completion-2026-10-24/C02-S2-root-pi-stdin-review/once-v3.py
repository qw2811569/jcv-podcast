#!/usr/bin/env python3
"""Root-only, one-shot metadata transport; preparing this file never invokes Pi."""
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import selectors
import signal
import stat
import subprocess
import sys
import time
from datetime import datetime, timezone
from types import MappingProxyType

ROOT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
BASE = ROOT / 'podcast/review/system-completion-2026-10-24/C02-S2-root-pi-stdin-review'
PACKET_ROOTS = MappingProxyType({
    'V': ROOT / 'podcast/review/system-completion-2026-10-24/C02-S2-VAC-extra-closeout-proposal/controller-user-approved/V/actual-dispatch/controller/pi-owner-extra-review',
    'S-A': ROOT / 'podcast/review/system-completion-2026-10-24/C02-S2-VAC-extra-closeout-proposal/controller-user-approved/S-A/actual-dispatch/controller/pi-owner-extra-review',
    'S-B': ROOT / 'podcast/review/system-completion-2026-10-24/C02-S2-VAC-extra-closeout-proposal/controller-user-approved/S-B/actual-dispatch/controller/pi-owner-extra-review',
    'S-C': ROOT / 'podcast/review/system-completion-2026-10-24/C02-S2-VAC-extra-closeout-proposal/controller-user-approved/S-C/actual-dispatch/controller/pi-owner-extra-review',
})
CWD = Path('/home/chenkuichen/app/jcv-podcast')
SESSION = Path('/home/chenkuichen/.pi/agent/sessions/--home-chenkuichen-app-jcv-podcast--/2026-10-23T05-28-27-509Z_05a23126-0698-47a3-a147-e0cd01493812.jsonl')
SESSION_ID = '05a23126-0698-47a3-a147-e0cd01493812'
WRAPPER = Path('/home/chenkuichen/.local/bin/pi-gpt')
NODE = '/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node'
PI_ALIAS = Path('/home/chenkuichen/.local/bin/pi')
PACKAGE = Path('/home/chenkuichen/.local/lib/node_modules/@earendil-works/pi-coding-agent')
FLAGS = ['--mode', 'json', '-p', '--session', str(SESSION), '--no-tools', '--no-extensions',
         '--no-mcp', '--no-skills', '--no-prompt-templates', '--no-context-files']
ARGV = [str(WRAPPER), *FLAGS]
PROCESS_ARGV = [NODE, str(PI_ALIAS), '--model', 'openai-codex/gpt-6.1-sol', *FLAGS]
RUNTIME_PINS = {
    str(WRAPPER): '0e788a6f9ebc4530e3d8699516c3bc8387d6fa86f758d89243969b252f70abfb',
    NODE: 'd95de52ccb76fb2c5775bf176f29f3025e4b19352c092aad51ce5d930717359f',
    str(PACKAGE / 'package.json'): 'c662a36f8bc47843393a60dc8616a34dfcc8376e8fcc96dbc2f1020c60e38e2a',
    str(PACKAGE / 'dist/bundle/cli.js'): 'e79626f2dd6f94aa45d30f3fa63cd84319a6eefcd150b353cfaf274366926774',
    str(PACKAGE / 'dist/bundle/cli-runtime.js'): 'c30fd8f7f1a50fdf4860b87613fc6e906d04cc1d4646360826e001abbd1f2152',
    str(PACKAGE / 'dist/bundle/chunks/chunk-OIM2DMFI.js'): '463db439b55a9c580d4c153492dcdd4e215fe4709ee71a876d4edff1074cdb8f',
}
# ECMAScript String.trim WhiteSpace + LineTerminator; Python str.strip differs.
JS_WS = ''.join(chr(i) for i in [9, 10, 11, 12, 13, 32, 160, 5760,
          *range(8192, 8203), 8232, 8233, 8239, 8287, 12288, 65279])


class Held(Exception):
    """Only fixed public codes escape this controller; never attach raw payloads."""


def need(condition, code):
    if not condition:
        raise Held(code)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def utc():
    return datetime.now(timezone.utc).isoformat()


def pairs(rows):
    out = {}
    for key, value in rows:
        need(key not in out, 'JSON_DUPLICATE_KEY')
        out[key] = value
    return out


def finite_float(raw):
    value = float(raw)
    need(math.isfinite(value), 'JSON_NONFINITE')
    return value


def json_load(data):
    try:
        return json.loads(data, object_pairs_hook=pairs, parse_float=finite_float,
                          parse_constant=lambda _: (_ for _ in ()).throw(Held('JSON_NONFINITE')))
    except json.JSONDecodeError as exc:
        issue = Held('JSON_INVALID')
        issue.position = {'line': exc.lineno, 'column': exc.colno, 'character': exc.pos}
        raise issue from None
    except (ValueError, UnicodeError):
        raise Held('JSON_INVALID') from None


def closed(value, keys, code):
    need(type(value) is dict and set(value) == set(keys), code)


def regular(path):
    need(path.is_absolute() and path.resolve(strict=True) == path, 'PATH_NOT_PHYSICAL')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    try:
        before = os.fstat(fd)
        need(stat.S_ISREG(before.st_mode), 'NOT_REGULAR')
        chunks = []
        while True:
            part = os.read(fd, 1024 * 1024)
            if not part:
                break
            chunks.append(part)
        data = b''.join(chunks)
        after = os.fstat(fd)
        live = path.lstat()
        need((before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns) ==
             (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns) and
             (live.st_dev, live.st_ino) == (before.st_dev, before.st_ino) and
             len(data) == before.st_size, 'FILE_CHANGED_WHILE_READING')
        return data, {'path': str(path), 'bytes': len(data), 'sha256': sha(data),
                      'dev': before.st_dev, 'inode': before.st_ino, 'mtime_ns': before.st_mtime_ns}
    finally:
        os.close(fd)


def pin(data, expected, code):
    closed(expected, ['bytes', 'sha256'], code)
    need(type(expected['bytes']) is int and expected['bytes'] >= 0 and
         type(expected['sha256']) is str and len(expected['sha256']) == 64 and
         len(data) == expected['bytes'] and sha(data) == expected['sha256'], code)


def put(path, value, binary=False):
    data = value if binary else (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'wb') as stream:
        stream.write(data)
        stream.flush()
        os.fsync(stream.fileno())
    return {'path': str(path), 'bytes': len(data), 'sha256': sha(data)}


def session_snapshot():
    data, metadata = regular(SESSION)
    need(data and data.endswith(b'\n'), 'SESSION_EMPTY_OR_PARTIAL')
    first = data.split(b'\n', 1)[0]
    header = json_load(first)
    need(type(header) is dict and set(header) <= {'type', 'version', 'id', 'timestamp', 'cwd', 'parentSession'} and
         type(header.get('timestamp')) is str and
         (header.get('parentSession') is None or type(header['parentSession']) is str) and
         header.get('type') == 'session' and
         header.get('version') == 3 and header.get('id') == SESSION_ID and
         header.get('cwd') == str(CWD), 'SESSION_HEADER_MISMATCH')
    metadata.update(header=header, header_sha256=sha(first))
    return data, metadata


def text_content(message):
    content = message.get('content')
    if type(content) is str:
        return content, 0, 0
    need(type(content) is list, 'MESSAGE_CONTENT_FORMAT')
    texts, calls, unknown = [], 0, 0
    for block in content:
        need(type(block) is dict, 'MESSAGE_BLOCK_FORMAT')
        if block.get('type') == 'text':
            need(type(block.get('text')) is str, 'TEXT_BLOCK_FORMAT')
            texts.append(block['text'])
        elif block.get('type') == 'toolCall':
            calls += 1
        elif block.get('type') not in ('thinking', 'redactedThinking'):
            unknown += 1
    return ''.join(texts), calls, unknown


def usage_metadata(value):
    if type(value) is not dict:
        return {}
    out = {}
    for key in ('input', 'output', 'cacheRead', 'cacheWrite', 'totalTokens', 'total'):
        if type(value.get(key)) in (int, float):
            out[key] = value[key]
    if type(value.get('cost')) is dict:
        out['cost'] = usage_metadata(value['cost'])
    return out


def public_message(message, include_text=False):
    need(type(message) is dict, 'MESSAGE_FORMAT')
    role = message.get('role')
    need(role in ('system', 'user', 'assistant', 'toolResult'), 'MESSAGE_ROLE_FORMAT')
    if role == 'system':
        # Native Pi emits a structured prompt/tool-loadout patch before the user.
        # Its content/section values/tool definitions never enter public output.
        need(set(message) <= {'role', 'content', 'sections', 'timestamp', 'toolsAdded', 'toolsRemoved'},
             'SYSTEM_MESSAGE_KEYS')
        need(type(message.get('content')) is str, 'SYSTEM_CONTENT_FORMAT')
        sections = message.get('sections', {})
        need(type(sections) is dict and all(type(k) is str and
             (v is None or type(v) is str) for k, v in sections.items()), 'SYSTEM_SECTIONS_FORMAT')
        added, removed = message.get('toolsAdded', []), message.get('toolsRemoved', [])
        need(type(added) is list and type(removed) is list, 'SYSTEM_TOOL_DECLARATIONS_FORMAT')
        need(all(type(item) is dict and type(item.get('name')) is str for item in added) and
             all(type(item) is dict and set(item) == {'name'} and type(item['name']) is str
                 for item in removed), 'SYSTEM_TOOL_DECLARATIONS_FORMAT')
        timestamp = message.get('timestamp')
        need(type(timestamp) in (int, float) and math.isfinite(timestamp), 'SYSTEM_TIMESTAMP_FORMAT')
        content = message['content'].encode()
        public = {'role': 'system', 'timestamp': timestamp,
                  'content_bytes': len(content), 'content_sha256': sha(content),
                  'sections_count': len(sections), 'section_keys': list(sections),
                  'section_value_types': {k: 'null' if v is None else 'string'
                                          for k, v in sections.items()},
                  'tools_added_count': len(added), 'tools_removed_count': len(removed),
                  'tool_call_blocks': 0, 'dropped_unknown_blocks': 0}
        return public, ''
    text, calls, unknown = text_content(message)
    out = {'role': role, 'text_bytes': len(text.encode()), 'text_sha256': sha(text.encode()),
           'tool_call_blocks': calls, 'dropped_unknown_blocks': unknown}
    if role == 'assistant':
        for key in ('stopReason', 'errorMessage', 'model', 'provider', 'api'):
            value = message.get(key)
            need(value is None or type(value) is str, 'ASSISTANT_METADATA_FORMAT')
            if value is not None:
                out[key] = value
        out['usage'] = usage_metadata(message.get('usage'))
        if include_text:
            out['text'] = text
    return out, text


class Events:
    SIMPLE = {'agent_start', 'turn_start', 'entry_appended', 'session_info_changed',
              'thinking_level_changed'}
    DELTAS = {'start', 'text_start', 'text_delta', 'text_end', 'thinking_start', 'thinking_delta',
              'thinking_end', 'toolcall_start', 'toolcall_delta', 'toolcall_end', 'done', 'error'}

    def __init__(self, stream, header):
        self.stream, self.header = stream, header
        self.counts = {}
        self.agent_end = 0
        self.last = None
        self.last_message_end = None
        self.tool_calls = 0
        self.tool_executions = 0
        self.errors = []
        self.runtime_process = None
        self.stream_pins = {}
        self.parse_errors = []

    def issue(self, code):
        if code not in self.errors:
            self.errors.append(code)

    def message(self, message, include_text=False):
        out, text = public_message(message, include_text)
        self.tool_calls += out['tool_call_blocks'] + int(out['role'] == 'toolResult')
        if out['dropped_unknown_blocks']:
            self.issue('UNKNOWN_MESSAGE_BLOCK')
        if out.get('tools_added_count', 0):
            self.issue('TOOLS_DECLARED_DESPITE_NO_TOOLS')
        if out['role'] == 'assistant' and (out.get('errorMessage') or out.get('stopReason') in ('error', 'aborted')):
            self.issue('ASSISTANT_ERROR')
        return out, text

    def line(self, raw, proc, phase='complete_line'):
        if not raw.strip():
            return
        try:
            event = json_load(raw)
        except Held as exc:
            record = {'type': 'controller_parse_error', 'code': str(exc), 'phase': phase,
                      'raw_line_without_LF_bytes': len(raw),
                      'raw_line_without_LF_sha256': sha(raw)}
            if hasattr(exc, 'position'):
                record['JSON_position'] = exc.position
            self.parse_errors.append(record)
            self.stream.write(json.dumps(record, ensure_ascii=False) + '\n')
            self.stream.flush()
            raise
        need(type(event) is dict and type(event.get('type')) is str, 'EVENT_FORMAT')
        kind = event['type']
        known = self.SIMPLE | {'session', 'message_start', 'message_update', 'message_end',
                'turn_end', 'agent_end', 'agent_settled', 'queue_update',
                'compaction_start', 'compaction_end', 'auto_retry_start', 'auto_retry_end',
                'summarization_retry_scheduled', 'summarization_retry_attempt_start',
                'summarization_retry_finished', 'bash_execution_update',
                'tool_execution_start', 'tool_execution_update', 'tool_execution_end'}
        need(kind in known, 'UNKNOWN_EVENT_FORMAT')
        self.counts[kind] = self.counts.get(kind, 0) + 1
        public = {'type': kind}
        if kind == 'session':
            need(event == self.header, 'STDOUT_SESSION_HEADER_MISMATCH')
            public.update(self.header)
            try:
                exe = os.readlink(f'/proc/{proc.pid}/exe')
                command = Path(f'/proc/{proc.pid}/cmdline').read_bytes()
                args = [v.decode() for v in command.rstrip(b'\0').split(b'\0')]
                # setupCli sets process.title='pi', which can rewrite /proc/cmdline.
                need(exe == NODE and (args == PROCESS_ARGV or args == ['pi']),
                     'ACTUAL_RUNTIME_ARGV_MISMATCH')
                self.runtime_process = {'PID': proc.pid, 'exe': exe,
                                        'cmdline_shape': 'exact_wrapper_expansion' if args == PROCESS_ARGV else 'process_title_pi',
                                        'pinned_wrapper_expansion': PROCESS_ARGV,
                                        'argv_raw_bytes': len(command), 'argv_raw_sha256': sha(command),
                                        'observed_UTC': utc(), 'Node_version_from_pinned_binary': 'v24.13.1'}
            except OSError:
                self.issue('ACTUAL_RUNTIME_NOT_OBSERVED')
        elif kind in ('message_start', 'message_end'):
            out, text = self.message(event.get('message'), kind == 'message_end')
            public['message'] = out
            if kind == 'message_end' and out['role'] == 'assistant':
                self.last_message_end = (out, text)
        elif kind == 'message_update':
            delta = event.get('assistantMessageEvent')
            need(type(delta) is dict and delta.get('type') in self.DELTAS, 'DELTA_FORMAT')
            public['subtype'] = delta['type']
            public['usage'] = usage_metadata(event.get('usage'))
            if delta['type'].startswith('toolcall_'):
                self.tool_calls += 1
            # No delta, thinking, partial, tool arguments or unknown payload is serialized.
        elif kind == 'turn_end':
            out, _ = self.message(event.get('message'))
            public['message'] = out
            results = event.get('toolResults')
            need(type(results) is list, 'TURN_TOOL_RESULTS_FORMAT')
            self.tool_executions += len(results)
            public['tool_results_count'] = len(results)
        elif kind == 'agent_end':
            need(type(event.get('willRetry')) is bool, 'AGENT_END_RETRY_FORMAT')
            public['willRetry'] = event['willRetry']
            if event['willRetry']:
                self.issue('NATIVE_RETRY_AFTER_AGENT_END_FORBIDDEN')
            messages = event.get('messages')
            need(type(messages) is list, 'AGENT_END_FORMAT')
            public['messages'] = []
            for message in messages:
                out, text = self.message(message)
                public['messages'].append(out)
                if out['role'] == 'assistant':
                    self.last = (out, text)
            self.agent_end += 1
        elif kind.startswith('tool_execution_') or kind == 'bash_execution_update':
            self.tool_executions += 1
        elif kind.startswith(('auto_retry_', 'summarization_retry_')):
            self.issue('NATIVE_AUTO_RETRY_FORBIDDEN')
            if type(event.get('errorMessage')) is str:
                public['errorMessage'] = event['errorMessage']
        elif kind == 'queue_update':
            for key in ('steering', 'followUp'):
                need(type(event.get(key)) is list, 'QUEUE_FORMAT')
                public[key + '_count'] = len(event[key])
                if event[key]:
                    self.issue('ADDITIONAL_QUEUED_PROMPT_FORBIDDEN')
        elif kind == 'agent_settled':
            need(type(event.get('aborted')) is bool, 'SETTLED_FORMAT')
            public['aborted'] = event['aborted']
            if event['aborted']:
                self.issue('AGENT_ABORTED')
        elif kind.startswith('compaction_'):
            need(event.get('reason') in ('manual', 'threshold', 'overflow'), 'COMPACTION_FORMAT')
            public['reason'] = event['reason']
            if kind == 'compaction_end':
                for key in ('aborted', 'willRetry'):
                    need(type(event.get(key)) is bool, 'COMPACTION_END_FORMAT')
                    public[key] = event[key]
                    if event[key]:
                        self.issue('COMPACTION_ABORT_OR_RETRY')
                if event.get('errorMessage'):
                    need(type(event['errorMessage']) is str, 'COMPACTION_ERROR_FORMAT')
                    public['errorMessage'] = event['errorMessage']
                    self.issue('COMPACTION_ERROR')
        self.stream.write(json.dumps(public, ensure_ascii=False) + '\n')
        if kind in ('session', 'message_end', 'agent_end'):
            self.stream.flush()
        if self.tool_calls or self.tool_executions:
            self.issue('TOOLS_OR_EXECUTION_OBSERVED')


def stop_child(proc, hard=False):
    # This is the Popen-owned OS group, not a new Pi session or a production lock.
    try:
        os.killpg(proc.pid, signal.SIGKILL if hard else signal.SIGTERM)
    except ProcessLookupError:
        pass


def pipe_once(proc, data, events, timeout):
    selector = selectors.DefaultSelector()
    for channel, stream, mode in [('stdin', proc.stdin, selectors.EVENT_WRITE),
                                  ('stdout', proc.stdout, selectors.EVENT_READ),
                                  ('stderr', proc.stderr, selectors.EVENT_READ)]:
        os.set_blocking(stream.fileno(), False)
        selector.register(stream, mode, channel)
    sent, pending = 0, b''
    hashes = {'stdout': hashlib.sha256(), 'stderr': hashlib.sha256()}
    sizes = {'stdout': 0, 'stderr': 0}
    eof = {'stdout': False, 'stderr': False}
    deadline, killed_at = time.monotonic() + timeout, None
    try:
        while selector.get_map() or proc.poll() is None:
            if time.monotonic() >= deadline:
                events.issue('TIMEOUT')
            if events.errors and killed_at is None:
                stop_child(proc)
                killed_at = time.monotonic()
            if killed_at is not None and time.monotonic() - killed_at > 3:
                stop_child(proc, hard=True)
            for key, _ in selector.select(0.25):
                stream, name = key.fileobj, key.data
                if name == 'stdin':
                    try:
                        written = os.write(stream.fileno(), data[sent:sent + 65536])
                        sent += written
                    except BrokenPipeError:
                        events.issue('STDIN_BROKEN_PIPE')
                        selector.unregister(stream)
                        stream.close()
                        continue
                    if sent == len(data):
                        selector.unregister(stream)
                        stream.close()
                    continue
                chunk = os.read(stream.fileno(), 65536)
                if not chunk:
                    eof[name] = True
                    selector.unregister(stream)
                    stream.close()
                    if name == 'stdout' and pending:
                        try:
                            events.line(pending, proc, phase='EOF_tail')
                        except Held as exc:
                            events.issue(str(exc))
                        pending = b''
                    continue
                hashes[name].update(chunk)
                sizes[name] += len(chunk)
                if name == 'stdout':
                    pending += chunk
                    while b'\n' in pending:
                        line, pending = pending.split(b'\n', 1)
                        try:
                            events.line(line, proc, phase='complete_line')
                        except Held as exc:
                            events.issue(str(exc))
            if proc.poll() is not None and 'stdin' in [k.data for k in selector.get_map().values()]:
                stream = proc.stdin
                selector.unregister(stream)
                stream.close()
                events.issue('STDIN_INCOMPLETE')
        if sent != len(data):
            events.issue('STDIN_INCOMPLETE')
    finally:
        events.stream_pins = {'stdin_sent_bytes': sent, 'stdout_raw_bytes': sizes['stdout'],
                'stdout_raw_sha256': hashes['stdout'].hexdigest(),
                'stderr_raw_bytes': sizes['stderr'], 'stderr_raw_sha256': hashes['stderr'].hexdigest(),
                'stdout_eof': eof['stdout'], 'stderr_eof': eof['stderr'],
                'raw_stdout_stderr_never_stored': True}
        selector.close()
    return events.stream_pins


def append_public(before_data, before, effective, report, output):
    facts = {'before': before, 'verified': False, 'failures': []}
    try:
        after_data, after = regular(SESSION)
        facts['after'] = after
        first = after_data.split(b'\n', 1)[0]
        facts['after_header_sha256'] = sha(first)
        need((before['dev'], before['inode']) == (after['dev'], after['inode']) and
             after_data[:len(before_data)] == before_data and
             first == before_data.split(b'\n', 1)[0],
             'SESSION_REPLACED_OR_OLD_PREFIX_CHANGED')
        facts['old_prefix_exact'] = True
        appended = after_data[len(before_data):]
        need(appended and appended.endswith(b'\n'), 'SESSION_APPEND_MISSING_OR_PARTIAL')
        users, assistants, tool_count = [], [], 0
        for raw in appended.splitlines():
            entry = json_load(raw)
            need(type(entry) is dict, 'SESSION_ENTRY_FORMAT')
            if entry.get('type') != 'message':
                # Non-message payloads (including compaction summaries) are not copied.
                continue
            out, text = public_message(entry.get('message'), include_text=True)
            tool_count += out['tool_call_blocks'] + int(out['role'] == 'toolResult')
            need(out['dropped_unknown_blocks'] == 0, 'SESSION_UNKNOWN_MESSAGE_BLOCK')
            need(out.get('tools_added_count', 0) == 0, 'SESSION_TOOLS_DECLARED_DESPITE_NO_TOOLS')
            row = {'type': 'message', 'message': out}
            for key in ('id', 'parentId', 'timestamp'):
                value = entry.get(key)
                need(value is None or (type(value) is str and len(value) <= 96),
                     'SESSION_ENTRY_METADATA_FORMAT')
                row[key] = value
            if out['role'] == 'user':
                users.append(text)
            elif out['role'] == 'assistant':
                assistants.append((out, text))
            output.write(json.dumps(row, ensure_ascii=False) + '\n')
        output.flush()
        facts.update(new_user_count=len(users), new_assistant_count=len(assistants),
                     session_tool_calls=tool_count)
        if len(users) == 1:
            facts.update(new_user_bytes=len(users[0].encode()),
                         new_user_sha256=sha(users[0].encode()))
        # A different writer's append cannot be adopted as this one review.
        need(len(users) == 1 and users[0].encode() == effective, 'SESSION_NEW_USER_HASH_MISMATCH')
        need(len(assistants) == 1 and assistants[-1][1] == report and
             assistants[-1][0].get('stopReason') == 'stop' and
             not assistants[-1][0].get('errorMessage') and tool_count == 0,
             'SESSION_NEW_ASSISTANT_MISMATCH_OR_TOOLS')
        facts.update(verified=True, new_assistant_text_sha256=sha(report.encode()))
    except Held as exc:
        facts['failures'].append(str(exc))
    except BaseException as exc:
        facts['failures'].append('SESSION_READBACK_' + type(exc).__name__)
    return facts


def admit(owner):
    need(Path(__file__).resolve() == BASE / 'once-v3.py', 'HELPER_WRONG_LOCATION')
    need(owner in PACKET_ROOTS, 'PACKET_OWNER_MISMATCH')
    directory = BASE / owner
    need(directory.is_dir() and directory.resolve(strict=True) == directory, 'OWNER_DIRECTORY_MISSING')
    raw_release, release_pin = regular(directory / 'root-release.json')
    release = json_load(raw_release)
    closed(release, ['schema', 'decision', 'owner', 'at_utc', 'helper_sha256', 'packet',
                     'actualstdin', 'effective', 'prefix', 'tail_marker', 'session_before',
                     'timeout_seconds'], 'RELEASE_KEYS')
    need(release['schema'] == 'C02-S2-root-pi-stdin-review-release/v1' and
         release['decision'] == 'ROOT_NAMED_RUN_ONCE' and release['owner'] == owner and
         type(release['at_utc']) is str and release['at_utc'], 'ROOT_RELEASE_REQUIRED')
    helper, _ = regular(BASE / 'once-v3.py')
    need(sha(helper) == release['helper_sha256'], 'HELPER_RELEASE_PIN_MISMATCH')
    closed(release['packet'], ['path', 'bytes', 'sha256'], 'PACKET_PIN_KEYS')
    need(type(release['packet']['path']) is str, 'PACKET_PATH_TYPE')
    path = Path(release['packet']['path'])
    need(path.is_absolute() and path == PACKET_ROOTS[owner] / 'packet.md', 'PACKET_OWNER_MISMATCH')
    packet, packet_pin = regular(path)
    pin(packet, {k: release['packet'][k] for k in ('bytes', 'sha256')}, 'PACKET_PIN_MISMATCH')
    stdin, stdin_pin = regular(directory / 'actualstdin.txt')
    pin(stdin, release['actualstdin'], 'STDIN_PIN_MISMATCH')
    prefix, tail = release['prefix'], release['tail_marker']
    need(type(prefix) is str and prefix.strip(JS_WS) and type(tail) is str and
         tail.strip(JS_WS) and tail[-1] not in JS_WS, 'PREFIX_OR_TAIL_MARKER_REQUIRED')
    need(stdin == prefix.encode() + packet + tail.encode() and stdin.count(packet) == 1,
         'FULL_PACKET_COMPOSITION_MISMATCH')
    effective = stdin.decode('utf-8').strip(JS_WS).encode('utf-8')
    need(effective, 'EMPTY_EFFECTIVE_STDIN')
    pin(effective, release['effective'], 'EFFECTIVE_JS_TRIM_PIN_MISMATCH')
    need(type(release['timeout_seconds']) is int and 1 <= release['timeout_seconds'] <= 7200,
         'ROOT_TIMEOUT_REQUIRED')
    runtime = []
    for name, digest in RUNTIME_PINS.items():
        value, meta = regular(Path(name))
        need(sha(value) == digest, 'INSTALLED_RUNTIME_PIN_DRIFT')
        runtime.append(meta)
    need(PI_ALIAS.resolve(strict=True) == PACKAGE / 'dist/bundle/cli.js', 'PI_ALIAS_TARGET_DRIFT')
    need(json_load((PACKAGE / 'package.json').read_bytes()).get('version') == '1.1.0',
         'PI_VERSION_DRIFT')
    before_data, before = session_snapshot()
    pin(before_data, release['session_before'], 'ROOT_SESSION_BEFORE_PIN_MISMATCH')
    return directory, release, stdin, effective, before_data, before, {
        'release': release_pin, 'packet': packet_pin, 'actualstdin': stdin_pin,
        'effective': {'bytes': len(effective), 'sha256': sha(effective)}, 'runtime': runtime}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('owner', choices=list(PACKET_ROOTS))
    owner = parser.parse_args().owner
    lock_fd, lock_identity, proc, output = None, None, None, None
    failures, stream_pins, session_pins = [], {}, {}
    before, release, input_pins = None, None, None
    before_data, effective = None, None
    report, runtime_process, returncode = '', None, None
    lock_removed, events = False, None
    start_utc, start_ns = None, None
    try:
        need(BASE.resolve(strict=True) == BASE, 'CONTROLLER_BASE_NOT_PHYSICAL')
        lock_fd = os.open(BASE / 'same05a-writer.lock', os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
        lock_stat = os.fstat(lock_fd)
        lock_identity = (lock_stat.st_dev, lock_stat.st_ino)
        os.write(lock_fd, (json.dumps({'owner': owner, 'controller_PID': os.getpid(),
                                     'UTC': utc(), 'nonce_ns': time.time_ns()}) + '\n').encode())
        directory, release, stdin, effective, before_data, before, input_pins = admit(owner)
        sentinel = {'owner': owner, 'controller_PID': os.getpid(), 'at_utc': utc(),
                    'release': input_pins['release'], 'stdin': input_pins['actualstdin'],
                    'session_id': SESSION_ID, 'automatic_retry': False}
        put(directory / 'submit-once.json', sentinel)
        output = directory / 'run'
        output.mkdir(mode=0o700)
        put(output / 'stdin.raw', stdin, binary=True)
        put(output / 'input-pins.json', input_pins)
        again, fresh = session_snapshot()
        need(again == before_data and (fresh['dev'], fresh['inode']) == lockless_identity(before),
             'SESSION_CHANGED_BEFORE_POPEN')
        public_path = output / 'public-events.ndjson'
        with public_path.open('x', encoding='utf-8') as public:
            os.chmod(public_path, 0o600)
            events = Events(public, before['header'])
            start_utc, start_ns = utc(), time.time_ns()
            proc = subprocess.Popen(ARGV, cwd=CWD, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                    stderr=subprocess.PIPE, close_fds=True, start_new_session=True)
            put(output / 'popen.json', {'argv': ARGV, 'cwd': str(CWD), 'PID': proc.pid,
                'OS_process_group': proc.pid, 'Pi_session': str(SESSION), 'Pi_session_id': SESSION_ID,
                'start_UTC': start_utc, 'start_ns': start_ns, 'stdin_in_argv': False,
                'new_Pi_session': False, 'Python': sys.version, 'Python_executable': sys.executable})
            stream_pins = pipe_once(proc, stdin, events, release['timeout_seconds'])
            returncode = proc.wait()
            failures.extend(events.errors)
            runtime_process = events.runtime_process
            need(returncode == 0, 'CLI_NONZERO')
            need(events.agent_end == 1 and events.counts.get('agent_start') == 1 and
                 events.counts.get('session') == 1, 'FINAL_EVENT_COUNTS')
            need(events.last is not None, 'FINAL_ASSISTANT_MISSING')
            last, report = events.last
            need(report.strip(JS_WS) and last.get('stopReason') == 'stop' and
                 not last.get('errorMessage') and last.get('provider') == 'openai-codex' and
                 last.get('model') == 'gpt-6.1-sol' and events.tool_calls == 0 and
                 events.tool_executions == 0 and runtime_process is not None, 'FINAL_ASSISTANT_NOT_COMPLETE')
            if events.last_message_end is not None:
                need(events.last_message_end[1] == report, 'STREAM_FINAL_TEXT_MISMATCH')
    except Held as exc:
        failures.append(str(exc))
    except BaseException as exc:
        # Never print exception text, raw stream content or a traceback.
        failures.append('CONTROLLER_' + type(exc).__name__)
    finally:
        if proc is not None and proc.poll() is None:
            stop_child(proc)
            try:
                proc.wait(timeout=3)
            except subprocess.TimeoutExpired:
                stop_child(proc, hard=True)
                proc.wait()
        if proc is not None:
            returncode = proc.returncode
        if events is not None:
            failures.extend(events.errors)
            runtime_process = events.runtime_process
            stream_pins = events.stream_pins
            if events.last is not None:
                report = events.last[1]
            elif events.last_message_end is not None:
                report = events.last_message_end[1]
        if output is not None and output.is_dir() and before is not None:
            try:
                with (output / 'session-public.ndjson').open('x', encoding='utf-8') as public_session:
                    os.chmod(output / 'session-public.ndjson', 0o600)
                    session_pins = append_public(before_data, before, effective, report, public_session)
                    failures.extend(session_pins['failures'])
            except BaseException as exc:
                failures.append('SESSION_RECEIPT_' + type(exc).__name__)
        if lock_fd is not None:
            try:
                live = (BASE / 'same05a-writer.lock').lstat()
                if (live.st_dev, live.st_ino) == lock_identity:
                    (BASE / 'same05a-writer.lock').unlink()
                    lock_removed = True
                else:
                    failures.append('FOREIGN_LOCK_INODE_PRESERVED')
            except FileNotFoundError:
                failures.append('OWN_LOCK_DISAPPEARED')
            except BaseException as exc:
                failures.append('LOCK_CLEANUP_' + type(exc).__name__)
            finally:
                try:
                    os.close(lock_fd)
                except OSError:
                    failures.append('LOCK_FD_CLOSE_FAILED')
    failures = sorted(set(failures))
    complete = bool(output and proc and not failures and session_pins.get('verified'))
    status = 'COMPLETED_REVIEW_NOT_SOURCE_ACCEPTANCE' if complete else 'HELD_NEGATIVE_NO_RETRY'
    receipt = {'schema': 'C02-S2-root-pi-stdin-completion/v1', 'owner': owner, 'status': status,
        'start_UTC': start_utc, 'start_ns': start_ns, 'end_UTC': utc(), 'end_ns': time.time_ns(),
        'PID': proc.pid if proc else None, 'exit': returncode, 'argv': ARGV, 'cwd': str(CWD),
        'stream_pins': stream_pins, 'runtime_process': runtime_process,
        'input_pins': input_pins, 'session_before': before, 'session_verification': session_pins,
        'event_counts': events.counts if events else {}, 'agent_end': events.agent_end if events else 0,
        'parser_errors_metadata_only': events.parse_errors if events else [],
        'toolcall_count': events.tool_calls if events else 0,
        'tool_execution_count': events.tool_executions if events else 0,
        'failures': failures, 'own_lock_inode_removed': lock_removed,
        'sentinel_never_cleared': True, 'new_Pi_session': False, 'automatic_retry': False,
        'source_accepted': False}
    try:
        if output is not None and output.is_dir():
            receipt['report'] = put(output / 'report.md', report.encode(), binary=True)
            put(output / 'envelope.json', receipt)
            put(output / 'completion-receipt.json', receipt)
        elif (BASE / owner).is_dir():
            put(BASE / owner / f'preflight-negative-{time.time_ns()}.json', receipt)
    except BaseException as exc:
        status = 'HELD_RECEIPT_WRITE_' + type(exc).__name__
        complete = False
    print(json.dumps({'owner': owner, 'status': status, 'completed': complete,
                      'output': str(output) if output else None, 'failures': failures}))
    return 0 if complete else 1


def lockless_identity(metadata):
    return metadata['dev'], metadata['inode']


if __name__ == '__main__':
    raise SystemExit(main())
