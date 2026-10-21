# B3 real trust repair — r2

Date: 2026-10-21 UTC

## Execution identity

- Checkout: `/workspace/jcv-podcast`
- Host: `1ac7fc64e191` (`Linux 6.18.44 x86_64`)
- Executing Cloud identity: `uid=0(root) gid=0(root) groups=0(root)`
- Required starting HEAD: `6df2a054fdabf9832a56d6c6a58944923bb1e74a`
- Branch observed at start: `work`

## Repair performed

- The release parser now hashes the complete strict CLI `{release,plan}` byte stream for
  `planFileSha256`, while it normalizes and hashes only the nested complete `Plan` for
  `planDigest`. The independent reviewed-plan byte digest remains separate.
- Source approval now consumes a root-custodied, bounded (1 GiB) `git archive` tar.gz as a
  stream. It validates every regular file and symlink against the complete source rows,
  including path, type, executable/symlink mode, byte length, SHA-256, and Git blob ID;
  duplicates, extras, traversal, sparse/special/hard-link members, short reads, and omitted
  rows are refused. It no longer incorrectly requires the pre-fast-forward live checkout to
  contain target bytes.
- Existing target Git objects and the recursive full target tree are checked through fixed
  `/usr/bin/git` argv, a minimal environment, disabled system/global config, disabled hooks
  and fsmonitor, restricted file protocol, and the configured nonzero owner when invoked by
  root.
- CI verification separates actual job IDs (`fast`, `friday-cards`, `bug45`, and
  `friday-operator`) from suite commands, binds run/job/attempt/head/checkout/tree/log
  identities, compares complete checkout rows with source rows, requires successful steps
  on `jcv-ci-1-p3`, pins the two raw workflow files to source-row bytes, rejects workflow
  bypasses, and validates success metrics and the sole named skip exception.
- Review verification now follows each aggregate row's exact report, launcher, and raw-report
  refs; binds round/source identity; enforces distinct Codex/OpenAI and Claude/Anthropic
  families; and validates exact launcher argv shape, exit status, and report/raw linkage.
- Root-custody tests no longer create `/root` paths. An ordinary UID takes and asserts the
  genuine custody-refusal branch, while a private syscall fake is limited to exercising the
  complete streamed archive parser algorithm. Synthetic fixtures remain explicitly
  non-authoritative.

## Checks actually executed

1. `python3 -m py_compile scripts/friday-operator/native_trust.py scripts/friday-operator/test_native_trust.py`
   — exit 0.
2. `python3 -I -B scripts/friday-operator/test_native_trust.py`
   — exit 0; 16 tests; `OK`.
3. `setpriv --reuid=65534 --regid=65534 --clear-groups /usr/bin/python3 -I -B scripts/friday-operator/test_native_trust.py`
   — exit 0; 16 tests; `OK`. This is the actual ordinary-UID compatibility run.
4. `git diff --check` — exit 0.

The first ordinary-UID attempt used the root-owned pyenv shim selected by `PATH` and exited
126 (`/root/.pyenv/shims/python3: Permission denied`). The recorded successful run therefore
uses the concrete system interpreter `/usr/bin/python3`; this is an environment-path fact,
not a skipped test.

Source SHA-256 values after the checks:

- `native_trust.py`: `dddf79f3b67d3bcf322d965d7db377dfa51aaa2cb7302c5765ee3f7dbaa0dd01`
- `test_native_trust.py`: `87bf404c502bbfc1116105ef78a11ca962963581e5c80d91dde359a286d43628`

## Explicit remaining gate

No VM/GCP operation, remote write, credential access, deployment, push, D1 staging run, or
MCP operation was performed. This report does **not** claim that root integration is accepted
or deployed, that Claude/Anthropic produced a review, or that D1 passed. A real custodied
release corpus and the separately authorized D1 staging/native run remain external gates.
