# Reviewer receipts（session 014）：argv 與身分

- **`candidate-56.log`、`old-trust-new-tests-red.log`**：
  - 樹：`git archive 3a2a6d1` 展開到 `/srv/p3/rv-fold/{new,red}`，兩者都換入 after test；new 另外換入 after trust。
  - 指令：`setpriv --reuid=1001 --regid=1002 --clear-groups env -i PATH=/opt/node22/bin:/usr/bin:/bin HOME=/home/p3owner LANG=C.UTF-8 /usr/bin/python3 -I -B <tree>/scripts/friday-operator/test_native_trust.py`，cwd 為 `/tmp`。
  - 結果：new exit 0；red exit 1。
- **`ci5-replay-reviewer.*`**：
  - 指令：以 root 在 Cloud 容器執行 `python3 -I -B ci5-verify-ci-replay.py /tmp/r5/podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022 /home/user/jcv-podcast before/native_trust.py after/native_trust.py`。
  - 腳本是作者的原 bytes（`b48f5490…`）。
  - `/tmp/r4` 與 `/tmp/r5` 分別是 `git archive 3a2a6d1` 與 `git archive f7517109`。
  - 輸出與作者的 `ci5-verify-ci-replay.json`（`73d306e6…`）逐 byte 相同。
- **`fold_probe.*`**：
  - 指令：`setpriv` 同上，`/usr/bin/python3 -I -B fold_probe.py /srv/p3/rv-fold/new`；依賴 PyYAML 6.0.3。
  - 結果：exit 0。
- **`independent_check.*`**：
  - 指令：以 root 執行 `python3 -I -B independent_check.py <dir>`。
  - 輸入：Root evidence f7517109 的 fast `job.json`（`5f800988…`），以及 3a2 的 `podcast-ci.yml`（`84715d88…`）。
