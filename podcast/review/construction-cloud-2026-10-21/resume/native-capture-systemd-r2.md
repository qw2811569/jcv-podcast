# Native capture / systemd bounded correction R2

## Scope and ruling

- Source branch/base: `p3/b3-resume-20261021` at `83e5d6585edb0805c434c8344d152258ead1720d`.
- Ownership stayed within native capture/systemd sources, their complete tests, and this report. No transaction, adapter, trust, manifest, workflow, package, credential, timer/unit, episode, original `SOURCE.json`, or original 28 pinned source files were changed.
- Candidate B3 remains **REJECT_INCOMPLETE**. This is bounded implementation/test evidence, not full B3, source-native, D1, deployment, or production acceptance.

## Findings and correction

### Pi I-N2: Git index witness

The prior reader deliberately read the raw index only after all Git queries. A one-time first-query A→B bytes/inode replacement could therefore make both complete passes agree on B. The reader now:

1. reads and retains the full raw index bytes and complete canonical inventory row before the first Git process of each pass;
2. compares that original witness after every helper-capable Git process and again at the end of the pass;
3. emits the catalog metadata and `indexSha` from that original witness rather than adopting a later observation;
4. fails closed as `GIT_INDEX_CHANGED` on disappearance, bytes change, metadata change, or inode replacement;
5. sets both `GIT_OPTIONAL_LOCKS=0` and fixed `git --no-optional-locks`; and
6. uses read-only plumbing (`diff-index --cached` and `diff-files`) so the fixed query set does not request an index refresh.

The canonical index row remains complete (including mode/uid/gid/dev/ino/bytes/hash), the full two-pass equality remains strict, and only the already-declared conservative `freeBytes` minimum normalization remains. Filesystem uid/dev are still exact.

### Mixed timer/service systemd properties

A real read-only observation established that `systemctl --user show jcv-ci-wake.timer --all` can exit 0 while omitting `MainPID` and `ControlGroup`: these are service-only for a known loaded timer. The public/private contract nevertheless intentionally remains the exact same twelve-string `PROPS` dictionary.

Both the capture reader and native helper now invoke `show --all` and apply one narrow type-applicability projection, only after observing `LoadState=loaded` and a known suffix:

- loaded `.timer`: absent `MainPID` and `ControlGroup` are represented as empty strings;
- loaded `.service`: absent `LastTriggerUSec` and `NextElapseUSecRealtime` are represented as empty strings.

These empty strings describe documented inapplicability, not invented observed native values. There is no generic `get(key, "")` path. Missing applicable fields (including service `MainPID` or any `ActiveState`), unknown loaded unit types, missing/unsupported load state, unknown fields, malformed lines, duplicates, failed commands, oversized output, and invalid UTF-8 continue to refuse. The original canonical `PROPS` source/schema and the existing `JobNew uos` / `JobRemoved uoss` callback correction remain intact.

## RED → GREEN and durable raw record

### RED against base `83e5d65`

The exact base sources were extracted with `git show` into `/tmp` solely to execute the old behavior; the durable result is reproduced here (the temporary paths are not relied on as evidence):

```text
$ python3 [targeted old native_systemd._show loaded-timer 10-key regression]
RED old loaded timer 10-key result: SYSTEMD_PROTOCOL_ERROR
systemd_red_exit=1

$ python3 [source-level old native_capture pre-first-query-witness regression]
RED old capture adopts post-query index; no pre-first-query witness
capture_red_exit=1
```

During GREEN development, the first complete capture run also usefully failed (exit 1) because real `git diff` changed index metadata; this exposed that detecting refresh after the fact was insufficient. The final fixed argv uses non-refreshing plumbing rather than accepting the mutation.

### GREEN complete affected suites

```text
$ python3 -I -B scripts/friday-operator/test_native_capture.py
Ran 23 tests in 5.950s
OK
SYNTHETIC_ONLY tests=23 failures=0 errors=0 skipped=0
exit=0

$ python3 -I -B scripts/friday-operator/test_native_systemd.py
Ran 25 tests in 0.213s
OK
exit=0
```

Capture coverage includes a real private Git repository/read-only query positive and a first-query one-time bytes-plus-inode replacement negative. Systemd coverage includes both allowed mixed-type pairs and negatives for missing applicable service `MainPID`, missing `ActiveState`, unknown loaded type/field, malformed/duplicate output, and failed `show`.

### Live read-only systemd attempt (no unit mutation)

```text
$ systemctl --user show jcv-ci-wake.timer --all -p LoadState -p ActiveState -p SubState -p UnitFileState -p MainPID -p ControlGroup -p FragmentPath -p DropInPaths -p InvocationID -p Result -p LastTriggerUSec -p NextElapseUSecRealtime
Failed to connect to bus: No medium found
exit=1
```

Limitation: this Cloud container has no available user manager, so no new live unit result could be collected here. No unit was started, stopped, enabled, installed, reloaded, or otherwise mutated.

### Integrity boundary

```text
$ sha256sum scripts/friday-operator/SOURCE.json
6e78ef808967fe42da09103ed62b2f7b7bfbc86ec1f545231380517afdc0efae  scripts/friday-operator/SOURCE.json
exit=0
```

The original source manifest was not modified. This correction does not close the other B3 integration, transaction, adapter, trust, native release, or real-host proof gaps.
