# Core native ERROR recovery execution

This directory preserves the new recovery run without altering the historical
native `ERROR` record.

## Result

`INCOMPLETE_DEVELOPMENT_BUDGET_EXHAUSTED`; no frozen-final command was run.

- `dev01` ran the selected test command and preserved its two genuine failures.
- `dev02` ran the same selected command after the scoped correction: 61/61 pass.
- `dev03` ran the helper proof and preserved its missing-layout failure.
- `dev04` ran the corrected-layout helper proof and preserved its genuine
  `REBIND_UNSUPPORTED` assertion failure.
- The proof source was corrected after `dev04`, but the four-command development
  allowance was exhausted. It is deliberately **not** presented as executed or
  passing, and neither final argv was started.

The `proof-view` directory is a regular-copy view. Its files were copied with
`--reflink=never`; `proof-view-nlinks.txt` records link count one and
`proof-view-symlinks.txt` is empty. The prematurely named `source-freeze.sha256`
is a development snapshot from before `dev03`, not a final freeze receipt.
