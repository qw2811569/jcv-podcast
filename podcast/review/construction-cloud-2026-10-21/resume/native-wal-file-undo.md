# B3 WAL / file undo bounded pass — 2026-10-21

Status: **REJECT_INCOMPLETE / HELD**. This is implementation evidence, not a native or deploy receipt. `SOURCE.json`, its 28 pinned files, `nativeAllowed:false`, and `formal:false` remain unchanged.

## Implemented in the transaction-owned slice

- WAL writes, apply envelope, contract checkpoints, proof files, marker content, and temporary replacements use a full-write loop plus `fsync`; transaction begin writes and syncs a fixed-vault `.begin` registration before creating transaction contents.
- Prepare checks capacity and same filesystem, validates every catalog object, creates durable root-private same-filesystem hardlinks for original regular files and symlinks, and retains original descriptions in the live backend. Original directories are recorded by identity and are not recreated by prepare.
- Backup hashing is streamed. The existing gzip/tar readback bounds compressed and expanded sizes; the implementation still uses bounded per-member accumulation during archive construction/readback, so genuinely large-file constant-memory archive custody is **not complete**.
- Strict JSON rejects duplicate keys and non-finite constants in WAL/contract/proof loading. `_verified_history` authenticates the immutable original contract/envelope/baseline and WAL intent/outcome chain, independently replays sealed outcomes, and treats mutable expected/phase only as checked checkpoints.
- `undo_actions` is closed and derived from verified history. It refuses non-COMMITTED transactions and preflights Git/timer/reload outcomes as unsupported before returning file steps. These unsupported typed cases remain **HELD**, not restored.
- Fresh restore lease creation rejects `lexists`, including a broken symlink marker. Historical prediction no longer compares a historical sealed PID to the replay process PID; current live lease checks remain separate.

## Explicit gaps

The end-to-end file `restore-step` dispatcher, duplicate-presentation projection, original-inode link/rename restoration, ABSENT/new-directory undo, and root adapter standalone restore orchestration are not complete in this bounded pass. Existing `restore_owned` is therefore not acceptable as a positive §12 implementation and no D1/native/deploy claim is made. Git and systemd undo are deliberately rejected by the verified-history dispatcher. No VM, credential, external repository, unit, or episode operation was performed.

## Local evidence

The private Linux filesystem suite exercises a real nonzero owner, real original FD/flock, durable original regular/symlink inode hardlinks, archive metadata, begin locator, sealed replay/checkpoint tamper refusal, marker mutual exclusion, and broken-symlink restore-marker refusal. Synthetic host metadata remains explicitly synthetic.
