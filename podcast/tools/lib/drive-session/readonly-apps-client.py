import sys
sys.dont_write_bytecode=True
#!/usr/bin/env python3
"""Existing EP67 read-only app-server transport, promoted without an auth-file reader."""
from pathlib import Path
import argparse, datetime, hashlib, json, os, selectors, subprocess, time

AUXILIARY_MCP = ('codebase-memory-mcp', 'jcv_work_order_memory', 'notion', 'pi', 'node_repl')


CONFIG_CHECK_BUDGET = 30
# One monotonic budget for the whole apps_only startup: config checks,
# initialize, thread/start and inventory. Drive tool calls keep their own bound.
STARTUP_BUDGET = 90
STARTUP_METHODS = ('initialize', 'thread/start', 'mcpServerStatus/list')


def undefined_server_reply(name):
    # Exact codex 0.172 `mcp get` answer for a name the config does not define
    # (checked against an isolated synthetic CODEX_HOME, never the host config).
    return "Error: No MCP server named '" + name + "' found."


def mcp_overrides(binary, names=AUXILIARY_MCP, budget=CONFIG_CHECK_BUDGET):
    """Disable overrides codex can load, sharing one monotonic budget.

    Stdout is always DEVNULL, so no MCP command, env value or credential reaches
    this process. A name is skipped only when proven undefined: the base config
    loads, the single override does not, and `codex mcp get <name>` exits 1 with
    exactly codex's "No MCP server named" line for that fixed name. That stderr
    is compared in memory and dropped; it never reaches a diagnostic. Any other
    exit, signal, reply, timeout, or a combined set codex will not load stops
    before app-server (and therefore Drive) starts.
    """
    deadline = time.monotonic() + budget
    def call(*args, read_error=False):
        remaining = deadline - time.monotonic()
        if remaining <= 0: raise RuntimeError('READONLY_APP_SERVER_CONFIG_CHECK_TIMEOUT')
        try:
            result = subprocess.run([binary, *args], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                    stderr=subprocess.PIPE if read_error else subprocess.DEVNULL,
                                    timeout=remaining, check=False)
        except subprocess.TimeoutExpired:
            raise RuntimeError('READONLY_APP_SERVER_CONFIG_CHECK_TIMEOUT') from None
        except OSError:
            raise RuntimeError('READONLY_APP_SERVER_CLI_UNAVAILABLE') from None
        return result
    def loads(*args): return call(*args).returncode == 0
    if not loads('mcp', 'list', '--json'): raise RuntimeError('READONLY_APP_SERVER_CONFIG_UNLOADABLE')
    overrides = []
    for name in names:
        override = 'mcp_servers.'+name+'.enabled=false'
        if loads('-c', override, 'mcp', 'list', '--json'):
            overrides.append(override); continue
        query = call('mcp', 'get', name, '--json', read_error=True)
        if query.returncode == 0: raise RuntimeError('READONLY_APP_SERVER_OVERRIDE_UNLOADABLE')
        undefined = query.returncode == 1 and query.stderr.decode('utf-8', 'replace').strip() == undefined_server_reply(name)
        query = None
        if not undefined: raise RuntimeError('READONLY_APP_SERVER_OVERRIDE_QUERY_FAILED')
        # Proven not defined on this host (e.g. jcv_work_order_memory on mac-mini).
    combined = [arg for override in overrides for arg in ('-c', override)]
    if overrides and not loads(*combined, 'mcp', 'list', '--json'):
        raise RuntimeError('READONLY_APP_SERVER_OVERRIDE_UNLOADABLE')
    return overrides


def deadline_error(method, child_exit):
    # Message stays exactly BOUNDED_RPC_METADATA_DEADLINE (plain RuntimeError):
    # retry/diagnostic consumers compare it verbatim. Context rides on attributes.
    error = RuntimeError('BOUNDED_RPC_METADATA_DEADLINE')
    error.rpc_method, error.child_exit = method, child_exit
    return error


def rpc_error(code):
    # Plain RuntimeError, message unchanged for integer codes (drive-cycle compares
    # e.g. RPC_ERROR_CODE_429). The validated int rides on .rpc_code for diagnostics.
    if type(code) is int and -2**31 <= code < 2**31:
        error = RuntimeError('RPC_ERROR_CODE_' + str(code)); error.rpc_code = code
    else:
        error = RuntimeError('RPC_ERROR_CODE_INVALID'); error.rpc_code = None
    return error


class AppServer:
    def __init__(self, apps_only=False, override_check=None):
        self.startup_deadline = None
        self.argv = ['/Users/chenkuichen/.nvm/versions/node/v24.13.1/bin/codex', 'app-server', '--stdio']
        if apps_only:
            # This Drive client needs built-in Apps only. Auxiliary MCP startup
            # otherwise exhausts the poll service's 128-task cap on this host.
            # Overrides affect this child, not config.toml, units, or launchers.
            # Codex rejects the whole config (exit 1, "invalid transport") when
            # an override names a server this host never defined, e.g.
            # jcv_work_order_memory on mac-mini; the child then dies before
            # initialize. Only overrides proven loadable are passed (see mcp_overrides).
            self.startup_deadline = time.monotonic() + STARTUP_BUDGET
            check = mcp_overrides if override_check is None else override_check
            for override in check(self.argv[0], budget=CONFIG_CHECK_BUDGET): self.argv += ['-c', override]
        self.process = subprocess.Popen(self.argv, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        self.selector = selectors.DefaultSelector()
        self.selector.register(self.process.stdout, selectors.EVENT_READ, 'stdout')
        self.selector.register(self.process.stderr, selectors.EVENT_READ, 'stderr')
        self.buffer, self.pending, self.sequence = b'', {}, 0
        self.stderr_bytes, self.server_requests_declined, self.requests = 0, [], []
        self.closed = None
    def rpc(self, method, params, timeout=25):
        if self.startup_deadline is not None and method in STARTUP_METHODS:
            remaining = self.startup_deadline - time.monotonic()
            if remaining <= 0: raise deadline_error(method, self.process.poll())
            timeout = min(timeout, remaining)
        self.sequence += 1
        ident = self.sequence
        try:
            self.process.stdin.write((json.dumps({'id': ident, 'method': method, 'params': params}) + '\n').encode())
            self.process.stdin.flush()
        except BrokenPipeError as error:
            # Child already closed stdin. A confirmed exit is the same terminal
            # condition as EOF-before-reply; otherwise the original error stands.
            try: child_exit = self.process.wait(timeout=2)
            except subprocess.TimeoutExpired: raise error from None
            raise deadline_error(method, child_exit) from None
        self.requests.append({'id': ident, 'method': method})
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            if ident not in self.pending and not self.selector.get_map() and self.process.poll() is not None:
                # Both pipes at EOF and the child has exited: no reply can come.
                raise deadline_error(method, self.process.returncode)
            if ident in self.pending:
                message = self.pending.pop(ident)
                if 'error' in message:
                    raise rpc_error(message['error'].get('code') if isinstance(message['error'], dict) else None)
                return message['result']
            for key, _ in self.selector.select(min(.5, max(0, deadline-time.monotonic()))):
                data = os.read(key.fileobj.fileno(), 65536)
                if not data:
                    self.selector.unregister(key.fileobj)
                    continue
                if key.data == 'stderr':
                    self.stderr_bytes += len(data)
                    continue
                self.buffer += data
                if len(self.buffer) > 20*1024*1024:
                    raise RuntimeError('BOUNDED_METADATA_BUFFER_EXCEEDED')
                while b'\n' in self.buffer:
                    line, self.buffer = self.buffer.split(b'\n', 1)
                    try: row = json.loads(line)
                    except ValueError: continue
                    if 'id' in row and ('result' in row or 'error' in row):
                        self.pending[row['id']] = row
                    elif 'id' in row:
                        handler = getattr(self, 'server_request_handler', None)
                        answer = handler(row) if callable(handler) else None
                        if answer is None:
                            self.server_requests_declined.append(row.get('method'))
                            answer = {'error': {'code': -32601, 'message': 'Read-only client declines authorization requests'}}
                        self.process.stdin.write((json.dumps({'id': row['id'], **answer}) + '\n').encode())
                        self.process.stdin.flush()
        raise deadline_error(method, self.process.poll())
    def open(self):
        self.rpc('initialize', {'clientInfo': {'name': 'jcv_p3_drive_schema_inventory', 'title': 'JCV read-only connector schema inventory', 'version': '1'}, 'capabilities': {'experimentalApi': True, 'explicitGatewayOauth': True, 'requestAttestation': False}})
        self.process.stdin.write(b'{"method":"initialized","params":{}}\n')
        self.process.stdin.flush()
        result = self.rpc('thread/start', {'ephemeral': True, 'cwd': str(Path.cwd()), 'approvalPolicy': 'never', 'sandbox': 'read-only', 'experimentalRawEvents': False, 'serviceName': 'jcv-p3-drive-schema-readonly'})
        thread = result.get('thread', {})
        if thread.get('ephemeral') is not True or not thread.get('id'):
            raise RuntimeError('EPHEMERAL_THREAD_NOT_CONFIRMED')
        self.thread_id = thread['id']
        return self
    def inventory(self):
        rows, cursor = [], None
        for _ in range(3):
            args = {'threadId': self.thread_id, 'detail': 'toolsAndAuthOnly', 'limit': 50}
            if cursor: args['cursor'] = cursor
            result = self.rpc('mcpServerStatus/list', args, timeout=30)
            rows.extend(result.get('data', []))
            cursor = result.get('nextCursor')
            if not cursor: return rows
        raise RuntimeError('INVENTORY_PAGINATION_INCOMPLETE')
    def close(self):
        if self.closed is not None: return self.closed
        try: self.process.stdin.close()
        except OSError: pass
        shutdown = 'EOF_NATURAL_EXIT'
        try: self.process.wait(timeout=4)
        except subprocess.TimeoutExpired:
            self.process.terminate()
            self.process.wait(timeout=4)
            shutdown = 'OWN_CHILD_TERMINATED_AFTER_EOF_WAIT'
        self.selector.close()
        self.closed = {'pid': self.process.pid, 'exit': self.process.returncode, 'shutdown': shutdown, 'reaped': True}
        return self.closed
