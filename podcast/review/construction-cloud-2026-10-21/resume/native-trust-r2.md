# Native trust resume r2 — I-N1 hook symlink preflight

Date: 2026-10-21 UTC
Starting source: branch `p3/b3-resume-20261021` request, checkout HEAD
`83e5d65` (`work` local branch)

## Finding and bounded correction

- Confirmed I-N1 in `_pure_git_preflight`: the old predicate rejected only an
  executable regular non-`.sample` file.  A real `.git/hooks/pre-commit`
  symlink therefore had `S_ISREG == false`, passed the predicate, and reached
  the first `subprocess.run` Git call.  This is an explicit closed-hook policy
  failure; this work does **not** infer that `rev-parse` or `ls-tree` executed
  the hook or demonstrated RCE.
- Hook-directory inspection now opens the already-checked directory with
  `O_DIRECTORY|O_NOFOLLOW`, compares the opened inode/type to the `lstat`
  observation, enumerates that directory FD, and performs each entry type read
  relative to the FD with `follow_symlinks=False`.  Every symlink and every
  non-regular/unknown entry refuses before Git.  A regular executable closed
  hook such as `pre-commit` still refuses.  A regular executable distribution
  file whose name ends in `.sample` remains allowed.
- Reviewed the other filesystem reads introduced by the current pure preflight:
  `.git`, `index`, `alternates`, and config endpoints already combine `lstat`
  type checks with explicit symlink refusal; config content is then opened with
  `O_NOFOLLOW` and checked against its original inode/size/mtime witness.  The
  hook enumeration was the same-class type bypass within this bounded scope;
  the FD-relative correction removes it without following the hook target.
- No source schema, alias/filter allowlist, manifest, workflow, package,
  original `SOURCE.json`, or pinned-file change was made.  The canonical
  `SOURCE.json` SHA-256 remains
  `6e78ef808967fe42da09103ed62b2f7b7bfbc86ec1f545231380517afdc0efae`.

## Regression and RED → GREEN evidence

The new regression creates an actual executable helper and an actual
`pre-commit` symlink to it.  It replaces `subprocess.run` with a sentinel that
records calls and raises `GIT_SENTINEL_REACHED`.  The fixed expectation is
`GIT_HOOKS_ACTIVE` and an empty call list.  The same test also checks that a
regular executable `pre-commit.sample` is accepted by the pure preflight and
that renaming it to executable `pre-commit` is refused.

The host has an active `/root/.gitconfig` containing unsupported sections.  An
initial RED attempt therefore refused at `GIT_CONFIG_UNSUPPORTED` before it
could isolate I-N1.  The committed regression narrowly makes `/etc/gitconfig`
absent and uses its temporary directory as `home`, so the result does not
depend on ambient Git policy.  No production behavior is mocked except the Git
call sentinel; real symlink and `lstat`/FD-relative entry types are used.

### Actual RED (old production code, completed affected test file)

Command:

```text
python3 -I -B scripts/friday-operator/test_native_trust.py
```

Exit **1**; `Ran 26 tests in 0.104s`; failures **1**, errors **0**, skips **0**.
Decisive raw output:

```text
FAIL: test_symlink_hook_refuses_before_git_runs (__main__.CompleteValidatorTests.test_symlink_hook_refuses_before_git_runs)
  File ".../test_native_trust.py", line 439, in git_sentinel
    raise AssertionError("GIT_SENTINEL_REACHED")
AssertionError: GIT_SENTINEL_REACHED

Ran 26 tests in 0.104s
FAILED (failures=1)
EXIT=1
```

This records that old code reached the first Git subprocess sentinel.  The
earlier non-isolated attempt also exited **1**, ran **26**, had failures **1**,
errors/skips **0**, and reported the ambient `GIT_CONFIG_UNSUPPORTED`; it was a
fixture-environment limitation rather than the I-N1 RED and was corrected
before modifying production code.

### Actual GREEN (fixed production code, completed affected test file)

Command:

```text
python3 -I -B scripts/friday-operator/test_native_trust.py
```

Exit **0**; `Ran 26 tests in 0.082s`; failures **0**, errors **0**, skips **0**.
Decisive raw output:

```text
test_symlink_hook_refuses_before_git_runs (...) ... ok
...
Ran 26 tests in 0.082s

OK
EXIT=0
```

The complete affected test file ran after the final test and production edits;
this was not a single-case invocation.  Temporary tee copies existed at
`/tmp/native-trust-r2-red.log` and `/tmp/native-trust-r2-green.log`, but those
paths are explicitly non-durable; the command, counts, exit statuses, and
decisive raw excerpts are retained here as the durable evidence.

## Additional checks

- `python3 -m py_compile scripts/friday-operator/native_trust.py scripts/friday-operator/test_native_trust.py`
  — exit **0**.
- `git diff --check` — exit **0**.
- `sha256sum scripts/friday-operator/SOURCE.json` — exit **0**, digest as
  recorded above.

## Limitations and disposition

- No external repository, production host, timer, credential, episode, native
  transaction/adapter/systemd/capture module, manifest, package, or workflow
  was read or changed for this correction.
- This result closes only the bounded I-N1 trust-preflight defect and its
  regression.  It is not evidence that hooks execute through the read-only Git
  commands, not a full native integration result, and not a D1/deployment or
  source-native acceptance claim.
- Candidate B3 remains **REJECT_INCOMPLETE**.  All pre-existing cross-module,
  real release corpus, staging, and independent review gates remain outside
  this ownership and unchanged.
