# 獨立窄審：run-checks.py 把 child 的 TMPDIR、TMP、TEMP 設為 /tmp

## 判定：ACCEPT_NARROW_CI_SYNTHETIC_TEMP

- 沒有 blocking 的 code issue。
- 這只是 source 層的窄判定，**不是** CI、native 或 release 接受。
- Root 與 Pi 的最終決定，以及同一棵樹的第三次完整 CI，仍然需要。

**身分**：
- 審查者是 Anthropic Claude Code cloud session `014ssXXWA8Muu1wDgc3uyMPS`。
- 作者是另一個 Cloud session `0129dDTbMcNRnM9sQ94UCmUj`。
- 候選 commit 是 `e45d84dc83f0a679c9ab62ff4d7ff0f89f1f61e2`（branch `claude/p3-b3-r2-native-source-0tu08o`），以唯讀方式 fetch。

## Subject（以 Git 讀取 exact bytes）

| 物件 | sha256 |
|---|---|
| `raw/ci-synthetic-temp/before/…/run-checks.py` | `e31fd755542ac12a0bbbbbc25a154143293e39bdacd37ebd7245eeaa30a0f3ca` |
| `raw/ci-synthetic-temp/after/…/run-checks.py` | `4b41572ed27104b9956a5c9d3d607126b1de9a4bf8e803a02450685260f2e7b6` |

- before 與 e35、Root frozen 的 a20f9a9，以及作者 tree 中的 production 檔，**bytes 完全相同**。
- `diff -u before after` 只有一個 hunk，+3／−0：兩行註解，加上 `env.update(TMPDIR='/tmp',TMP='/tmp',TEMP='/tmp')`，位置緊接在 env 的 sanitize 之後，在 SUITES 迴圈之前。
- 作者 tree 的其餘部分與 e35 差異很大，我沒有使用，也沒有 merge。驗證一律以 a20f9a9 為基準。

## 核對

1. **原因成立。** a20 的 `jcv-p3-ci-runner.service` 明設 `TMPDIR`、`TMP`、`TEMP=/srv/jcv-p3-ci/job/tmp`（第 14–16 行）。`main()` 只去掉 `GIT_*` 與 `PYTHON*`，所以 child 會繼承這個值。原件 fixture 用 `tempfile` 的預設目錄建立 `SYNTHETIC-*` parent，於是它落在 `/srv` 之下。`CHILD` 中的 guard 要求 `repo` 的實體祖先包含 `/tmp` 或 `/var/tmp`，因此 binding 的 3 個測試被拒為 `SYNTHETIC_OWNER_SCOPE`，之後 `SystemExit` 結束，transaction 套件沒有執行。這與真 CI job `119770520984` 的失敗一致。
2. **child 的 env 範圍最小。**
   - `env` 是 `os.environ` 推導出的新 dict，`update` 只作用在傳給 child 的 env 上。parent 自己的 `os.environ` 與繼承來的 `TMPDIR` 都沒有被改。
   - 三個變數一致設成 `/tmp`，這是 Python `tempfile` 依序檢查的三個名稱，不會留下優先序上的歧義。
   - 其他 env 都照原樣傳遞。
3. **guard、身分、sanitize、import 檢查都沒有改。**
   - `CHILD` 字串逐 byte 不變，包括 `SYNTHETIC-` 前綴、`/tmp` 或 `/var/tmp` 祖先、euid、0700、非 symlink 的 marker，以及 `NONROOT_SYNTHETIC_GROUP_REQUIRED`、`OS_IDENTITY_CHANGED`、`EXTERNAL_CHECKOUT_IMPORT`、`not result.skipped`。
   - `verify_sources` 在每個 suite 之前與之後都會執行，仍要求 SOURCE28 為 28 個檔、`nativeAllowed` 與 `formal` 都是 false。
   - 子程序仍是 `-I -B`、stdin 為 DEVNULL、`check=False`，非零即結束。
   - 沒有新增 skip、CLI、selector 或 clock。
4. **pins 不受影響。** 用 git grep 在 e35 上查，`run-checks.py` 不在 `SOURCE.json`、`NATIVE-SOURCE.json` 或 `vm-runtime-manifest.json` 中。它只以指令字串的形式出現，包括 `native_trust.py:41` 的 `REQUIRED_COMMANDS`、workflow 第 113 行、`friday-ci-contract.test.mjs:48`，這些字串都沒有被改。e35、a20 與候選 commit 的 `scripts/friday-operator/source` tree 相同（`1a9ec525…`），SOURCE.json 都是 `6e78ef80…`。
5. **實體 /tmp 與 PrivateTmp 下的可寫性。**
   - a20 的 unit 設有 `ProtectSystem=strict`、`PrivateTmp=yes`、`ReadWritePaths=/srv/jcv-p3-ci/job`。systemd 的 PrivateTmp 會為該 service 掛載私有、可寫的 `/tmp` 與 `/var/tmp`，在 strict 模式下仍然可寫，也沒有 noexec。
   - 在 namespace 裡，路徑仍然是 `/tmp/...`，所以 `rt.physical` 會得到 `/tmp` 之下的路徑，guard 可以通過。
   - 由於 `/tmp` 是 service 私有的，在 CI 上也不會與其他使用者共用。在一般主機上，fixture parent 本來就由 `mkdtemp` 以 0700 建立，guard 也檢查 owner 與 mode，這與 TMPDIR 未設時的原有行為相同，沒有新的暴露面。
   - 實際 runner 上的可寫性，仍由第三次 CI 實證。這是流程項目，不是 finding。
6. **清理與不外洩。** 我的 after 執行結束後，`/tmp/SYNTHETIC-*` 為 0，`/tmp` 頂層沒有屬於 1001 的新檔。繼承的 TMPDIR 在 after 執行中完全沒有被動過（目錄 mtime 與 sentinel 都相同）；before 執行則確實寫入了它。

## 作者的 raw（以 Git 讀取 `e45d84dc` 核對）

- **四個 case 的 argv、結果、stderr 與我的判讀一致：**

| case | 結果 |
|---|---|
| before（`/srv` TMPDIR） | exit 1；71 OK、5 個中 3 errors（`SYNTHETIC_OWNER_SCOPE`，三個 binding 測試名） |
| after（`/srv` TMPDIR） | exit 0，71 + 5 + 3 = 79 OK |
| after-tmp | exit 0，79 OK |
| mutant（只保留註解、拿掉 update） | 同 before 的 3 errors，即這行是必要的 |

- 每個 case 結束後，`source-after.txt` 都是 SOURCE `6e78ef80`、28 個檔、沒有 drift、`nativeAllowed False`、`formal False`。
- 在 before 與 mutant 中，繼承目錄的 mtime 改變；在 after 中不變。
- `guard-probe-after.json`：parent 在 `/tmp` 之外、mode 0755、沒有前綴、marker 錯誤、marker 是 symlink，五種都拒為 `SYNTHETIC_OWNER_SCOPE`；正確的 `/tmp` fixture 會通過 guard。
- `SHA256SUMS` 共 48 行。
- 作者如實記錄本環境是 nonroot、沒有 PrivateTmp、`/tmp` 為容器共用，也記錄第一次 before 實驗放錯位置而不採用，沒有宣稱 native 或 release。

## 我自己的 focused 驗證

- **環境**：
  - 原始碼：`git archive a20f9a9`，放到私有目錄 `/srv/p3/rv-cist/{before,after}`，after 只換入 `4b41572e` 這一個檔；
  - 身分：`setpriv --reuid=1001 --regid=1002 --clear-groups`；
  - env：`env -i HOME=/home/p3owner PATH=/opt/node22/bin:/usr/bin:/bin LANG=C.UTF-8 TMPDIR=TMP=TEMP=/srv/p3/rc-job/tmp`，該目錄屬於 1001、mode 0700，內含 sentinel；
  - 指令：`/usr/bin/python3 -I -B scripts/friday-operator/run-checks.py`。
- **結果**：

| bytes | exit | 耗時 | 測試 | `SYNTHETIC_OWNER_SCOPE` |
|---|---|---|---|---|
| before | 1 | 2.0 s | Ran 71 OK；Ran 5 FAILED (errors=3) | 3 |
| after | 0 | 125.3 s | Ran 71 OK；Ran 5 OK；Ran 3 OK，共 79 | 0 |

- **log sha256**：

| log | sha256 |
|---|---|
| before stderr | `df38154f…` |
| before stdout | `0dc9c328…` |
| after stderr | `6dc564b9…` |
| after stdout | `4c74b0f4…` |

- 輸出中都有 `PINNED_SYNTHETIC_SOURCE_FILES 28`，以及 `DECLARED_SYNTHETIC_OWNER chenkuichen/1001; ACTUAL_OS_UID 1001`。
- 兩個檔的 sha 在執行前後都沒有變。
- 我沒有跑大型的 20 個 suite、Node matrix、VM 或 CI。

## 非阻擋觀察

- **N1**：evidence 套件在兩種 TMPDIR 下都會通過，所以統一覆寫三個變數沒有擴大影響面。若日後 fixture 改為允許 job tmp，應改的是 guard 本身，那屬於另一個 SOURCE28 決策，不在本輪範圍內。

## 範圍

- 不審 Native6 source。
- 沒有改 production、原 guard 或原檔，沒有 merge 作者的 tree，也沒有動 Root 的 a20 分支。
- 唯一的寫入是本報告，只 push 到 `claude/p3-r2-c1-absence-uz7ct5`。
