# B3 native capture r2 — Cloud construction and root/Pi handoff

Date: 2026-10-21 UTC. This is a source-construction report, **not** a native
host, Claude, MCP, D1, deployment, or production acceptance receipt.

## Concrete execution record

- cwd: `/workspace/jcv-podcast`
- host: `5383ae2c3e50`
- starting HEAD: `6df2a054fdabf9832a56d6c6a58944923bb1e74a`
- command: `python3 -I -B scripts/friday-operator/test_native_capture.py`
- exit: `0`; 15 tests, 0 failures, 0 errors, 0 skipped; test evidence is
  explicitly `SYNTHETIC_ONLY`.
- command: `git diff --check`; exit: `0`.
- pre-commit source SHA-256:
  - `native_capture.py`: `2ad3c74743ee67241557aecf1e613fea2d354600fffa3b8647d997a89141278d`
  - `test_native_capture.py`: `66b1a7889becca672eaf096a4da23663e408d2c9e19df5925d309dd93015b1ce`

No VM/GCP live operation, remote write, credential use, deploy, push, or D1
run was performed. Root still owns the real CLI/integration and environmental
prerequisite gate.

## Repaired production observer

The reader now performs real bounded Google link-local metadata requests with
the required header and a proxy-disabled opener; independently pins and runs
the shared helper as the configured nonzero owner; reads and validates the
peer receipt; inventories repo/runtime/episodes/aliases/unit roots and raw Git
index; obtains staged, unstaged, untracked, ignored and porcelain evidence;
queries live systemd properties (including `InvocationID` and
`NextElapseUSecRealtime`); and invokes the canonical `/proc`, cgroup and kernel
lock audits. It performs two complete observation passes bracketed by four
actual root checks and re-reads metadata at the end. Coverage bits are derived
from successful probes rather than assigned wholesale. Public inspection can
therefore return honest gaps without passing the authoritative phase subject
comparison; `observe` retains that comparison.

Before Git execution, the reader opens `.git/config` without following the
repository entry, recursively inspects includes, refuses filters/textconv,
fsmonitor, hook-path and external Git environment/object/index/worktree
injection, and rejects executable hooks while allowing inert executable
`*.sample` templates. Git runs a closed read-only argv with optional locking
disabled, no status refresh, clean environment and dropped uid/gid/groups.
Permission failures are no longer reported as `ABSENT`.

Lease observation accepts only the operator's phase lease and proves the
current PID/start ticks plus original producer/marker FD-to-path inode,
ownership, mode and content hash. It does not exclude unrelated root writers.
Disk and loaded pins are observed independently, so intermediate phases can
truthfully differ.

## Peer receipt shape implemented

The strict JSON document has exactly:

```text
schema = "friday-native-peer/v1"
identity = {name, project, instanceId} for the other host
revision = configured shared revision
stateSha256 = configured shared state digest
at = timezone-aware ISO-8601 timestamp
receiptSha256 = guard digest of the other five fields
```

The configured reference independently pins path, byte length and SHA-256.
The file must be root-owned, not group/other writable, represent a different
identity, match current shared revision/state, and be no older than
`peerMaxAgeSec`. Synthetic tests/fakes remain labelled synthetic.

## Root/Pi review disposition

Source-level review: the rejected unconditional gap, baseline copy, fabricated
coverage and fabricated audit-count paths were removed. Drift returned by a
probe is not normalized into successful evidence. The complete branch can
reach zero gaps only if every actual scope succeeds.

Still required before acceptance: root must exercise this reader through the
real adapter/CLI on the approved native host, validate the exact release refs
and current host schema, and compare the resulting complete canonical Capture
against the independently approved phase. This Cloud run supplies no such
native or D1 evidence.
