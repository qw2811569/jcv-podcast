#!/usr/bin/env python3
"""JP-109 host clocks and scheduler instance lock (no network, no secrets).

awake_ns stops while the host sleeps (macOS CLOCK_UPTIME_RAW / Linux CLOCK_MONOTONIC);
total_ns keeps counting through sleep (macOS CLOCK_MONOTONIC_RAW / Linux CLOCK_BOOTTIME).
total_ns - awake_ns is the host's accumulated sleep since boot, comparable across processes.

  --once           print one JSON observation
  --lock <file>    take an exclusive flock (held for this process's lifetime), print LOCKED or
                   exit 75 with BUSY; then answer each stdin line with "awake total wall";
                   stdin EOF (scheduler gone) releases the lock by exiting.
"""
import sys
sys.dont_write_bytecode = True
import fcntl, json, os, stat, time

if sys.platform == 'darwin':
    AWAKE, TOTAL = time.CLOCK_UPTIME_RAW, time.CLOCK_MONOTONIC_RAW
else:
    AWAKE, TOTAL = time.CLOCK_MONOTONIC, time.CLOCK_BOOTTIME


def observe():
    return time.clock_gettime_ns(AWAKE), time.clock_gettime_ns(TOTAL), time.time_ns()


def main(argv):
    if argv == ['--once']:
        awake, total, wall = observe()
        print(json.dumps({'awake_ns': awake, 'total_ns': total, 'wall_ns': wall, 'sleep_ns': total - awake}))
        return 0
    if len(argv) == 2 and argv[0] == '--lock' and os.path.isabs(argv[1]):
        fd = os.open(argv[1], os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
            print('INVALID_LOCK', flush=True); return 2
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            print('BUSY', flush=True); return 75
        os.ftruncate(fd, 0); os.write(fd, str(os.getppid()).encode() + b'\n')
        print('LOCKED', flush=True)
        for _ in sys.stdin:
            awake, total, wall = observe()
            sys.stdout.write('%d %d %d\n' % (awake, total, wall)); sys.stdout.flush()
        return 0
    print('USAGE', file=sys.stderr); return 2


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
