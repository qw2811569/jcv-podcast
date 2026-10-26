# NP-NATIVE-PARALLEL isolation census

- Scope: the exact 12 named test files and their local import/fixture paths were read before implementation.
- Direct textual census: no named test contains `listen(`, `createServer`, `process.chdir`, or `detached: true` as a shared fixed endpoint. The test fixtures use `os.tmpdir()`/`fs.mkdtempSync()` and fixture-root-relative writes and locks.
- Imported writer census: calendar/missed issuance, source-freeze, authority, inbox, handoff, and receipt writers accept or derive fixture roots. Their test calls bind writes/locks beneath those freshly-created roots. The EP65 tests likewise create their evidence/fixture roots beneath `os.tmpdir()`.
- Isolation selected: every group receives a distinct mode-0700 `TMPDIR`/`TMP`/`TEMP`, work directory, and runtime output below the new job output. The sealed checkout and installed dependencies are shared read-only. The Node tests retain repository cwd because ESM imports are repository-relative; fixture writes remain redirected by the per-group temp environment.
- Runtime fail-closed proof: the supervisor pins the 12 tests, four construction files, and protected CI/controller files before and after execution; drift fails the run. It launches fixed argv arrays without shell transport and records `/proc` PID/PGID/SID/start-ticks/argv snapshots.
- Boundary: this census is source/static analysis. It is not a true Node-suite run, native runner acceptance, billing proof, or GitHub trial.
