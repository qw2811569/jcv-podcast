#!/usr/bin/env python3
"""JP-107 chain reaper: return only after every descendant of the entry ended.

deploy-staged.mjs runs `python3 reaper.py <argv...>` while it holds the common
lock.  A process-group check alone is not enough: GNU `timeout` (used by the
retained recovery entry's rollback.sh) moves itself and its command into a new
process group, and a daemonising descendant can leave its group too.  This
process marks itself a child subreaper (Linux prctl PR_SET_CHILD_SUBREAPER), so
every orphaned descendant is re-parented here instead of to init, and it exits
only when waitpid() reports no child left at all.  Signals it receives are
passed on to every live descendant.  Without Linux prctl it refuses (fail
closed) and starts nothing.

When every descendant has been reaped it writes exactly one line
`REAPED_ALL <exit status>` to fd 3 (its private report channel from
deploy-staged.mjs; made non-inheritable first, so no descendant holds it) and
returns.  If it dies before that, no report exists and the wrapper keeps the
lock.

Exit status: the direct child's status (128+N if it died by signal N);
71 if the subreaper could not be set (nothing started) or no child status was seen.
"""
import ctypes
import os
import signal
import sys

PR_SET_CHILD_SUBREAPER = 36


def descendants(root):
    parents = {}
    for name in os.listdir('/proc'):
        if not name.isdecimal():
            continue
        try:
            text = open(f'/proc/{name}/stat').read()
            parents[int(name)] = int(text[text.rindex(')') + 2:].split()[1])
        except (OSError, ValueError):
            continue
    found, frontier = set(), {root}
    while frontier:
        frontier = {p for p, pp in parents.items() if pp in frontier} - found
        found |= frontier
    return found


def main(argv):
    if not argv:
        print('usage: reaper.py <argv...>', file=sys.stderr)
        return 64
    try:
        libc = ctypes.CDLL(None, use_errno=True)
        if libc.prctl(PR_SET_CHILD_SUBREAPER, 1, 0, 0, 0) != 0:
            raise OSError(ctypes.get_errno(), 'prctl')
    except (OSError, AttributeError) as error:
        print(f'{{"tool":"jp107-reaper","status":"SUBREAPER_UNAVAILABLE","error":"{error}"}}', file=sys.stderr)
        return 71
    try:
        os.set_inheritable(3, False)
        report = 3
    except OSError:
        report = None
    me = os.getpid()

    def forward(signum, _frame):
        for pid in descendants(me):
            try:
                os.kill(pid, signum)
            except ProcessLookupError:
                pass

    for s in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
        signal.signal(s, forward)
    child = os.fork()
    if child == 0:
        for s in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
            signal.signal(s, signal.SIG_DFL)
        try:
            os.execv(argv[0], argv)
        finally:
            os._exit(127)
    result = None
    while True:
        try:
            pid, status = os.waitpid(-1, 0)
        except ChildProcessError:
            break
        except InterruptedError:
            continue
        if pid == child:
            result = os.waitstatus_to_exitcode(status)
    if result is None:
        return 71
    code = 128 - result if result < 0 else result
    if report is not None:
        os.write(report, f'REAPED_ALL {code}\n'.encode())
        os.close(report)
    return code


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
