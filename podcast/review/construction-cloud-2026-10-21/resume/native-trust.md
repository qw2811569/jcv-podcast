# Native trust resume（I4／I3 trust-config）

## Findings 與修正

- **I4 row binding：** `source.nativeRows` 現在逐列與完整 artifact `source.rows` 比對全部欄位；`manifestRef` 的 bytes／SHA 必須精確綁定 artifact 的 `deploy/vm-runtime-manifest.json` regular blob row。未新增 `source.manifest` 或 `sourceDigest`，`SOURCE_KEYS` 維持 canonical descriptor。
- **I4 Git ordering：** target object/tree 的第一個 Git subprocess 前新增純 filesystem/environment preflight；拒絕外部 gitdir/worktree/index/config、alternates、active hooks、alias/filter/diff textconv/fsmonitor，以及不在窄 allowlist 的 config knob。測試把 `subprocess.run` 換成記錄 sentinel，四種惡意設定均在零次 Git 呼叫時拒絕。
- **I3 trust/config：** repo、home 與每一層 parent 以 `lstat` 檢查，endpoint 或 parent symlink 均拒絕；既有 root-custodied Ref 讀取仍使用逐層 dirfd、`O_NOFOLLOW` 與 inode/stat witness。
- `scripts/friday-operator/SOURCE.json` 未修改；檢查 SHA256 仍為 `6e78ef808967fe42da09103ed62b2f7b7bfbc86ec1f545231380517afdc0efae`，其 28 個 pinned files、`nativeAllowed:false`、`formal:false` 均未變更。

## RED → GREEN 與原始結果

- RED exact command：`python3 -I -B scripts/friday-operator/test_native_trust.py`；exit **1**，`Ran 25 tests`，`FAILED (errors=7)`，skips **0**。新增的 row-binding、Git-before-helper、physical-path regressions 因三個 production helpers 尚不存在而分別出現 `AttributeError`；Git sentinel 沒有被呼叫。
- GREEN exact command：`python3 -I -B scripts/friday-operator/test_native_trust.py`；exit **0**，`Ran 25 tests in 0.076s`，`OK`，failures/errors/skips **0**。完整 native trust test file 已執行，不是只跑新增 case。
- Additional exact checks：`git diff --check`（exit **0**）；`python3 -m py_compile scripts/friday-operator/native_trust.py scripts/friday-operator/test_native_trust.py`（exit **0**）；`sha256sum scripts/friday-operator/SOURCE.json`（exit **0**，上述 canonical SHA）。

## Diff 與剩餘 positive gaps

- 僅變更指定的 `native_trust.py`、`test_native_trust.py` 與本報告；沒有碰 capture／transaction／adapter／systemd、manifest、episode/audio/holdings/publication state、production、timer 或 credential。
- 這只關閉 I4 與 I3 的 trust/config 半部；未聲稱 graph coverage、native engine acceptance 或 deployment authority。C1–C6、I1–I3 mutation/child custody 的完整 positive apply→resume→commit、精確 restore/replay、真 systemd／D1／跨 family release gates 仍未在此 ownership 內完成；任何無法證明 effect 的路徑仍須 **HELD**。候選仍為明確 **REJECTED**，待 root 與 Pi 獨立 review。
