# B3 native systemd helper — Cloud construction record

Date: 2026-10-21 (UTC)
Scope: `native_systemd.py` and its private test only; no VM/GCP operation or release approval was performed.

## Implementation

- The public helper accepts only `StartUnit`/`StopUnit` and bounded ASCII `.timer` names. It validates the real nonzero account, physical owner home, exact canonical property map, and bounded timeout before forking.
- The parent seals the already loaded helper bytes in a Linux memfd, executes that same descriptor with isolated Python, clears supplementary groups, sets the configured gid/uid, and supplies only bounded strict JSON data on stdin. The child rejects root or mismatched credentials.
- The nonzero child loads the distro-owned `libsystemd.so.0` with `ctypes`. It installs `JobNew` and `JobRemoved` matches and calls `Manager.Subscribe` on one user-bus connection before invoking `StartUnit`/`StopUnit` in `fail` mode.
- The causal state machine retains signals received synchronously during the method call, binds the returned job path/id/unit, rejects same-unit foreign or conflicting/duplicate jobs and every non-`done` result, and uses a monotonic deadline.
- After the owned completion it performs two fixed `/usr/bin/systemctl --user show` reads of the canonical properties, draining that same bus around reads. Only identical property maps with the requested timer idle state are returned.
- Every C message reply, match slot, and bus reference has an explicit unref path. Python callback objects remain live until slots are released.

## Evidence classification

The callback/state-machine suite is explicitly **SYNTHETIC**: it drives the real production `_protocol` logic but does not claim a live systemd manager, D1, Claude review, deployment, or release evidence. It covers registration ordering, a signal before method reply, delayed completion, wrong/foreign/duplicate jobs, failed results, bounded no-event behavior, property races, state mismatch, and cleanup behavior.

The kernel checks are real local Linux evidence: the root Cloud process forks, clears groups, and transitions to an installed nonzero uid/gid; a separately created memfd is kernel-sealed and rejects mutation. A live user manager is intentionally not fabricated. Root must separately run the private transient timer and later D1 through this exact API when their user bus and release approvals exist.
