# CI friday-operator：SYNTHETIC fixture 暫存目錄修正（run-checks.py）

- **作者：** Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`。
- **before：** frozen `a20f9a95e7e1d66dcd24375c3ca2fbd2078208b5`（tree `1dafd73a…`，已核實）的 `scripts/friday-operator/run-checks.py`，以 `git archive` 放在私有目錄。
- **只改這一個檔。** exact bytes 放在本分支的 `raw/ci-synthetic-temp/{before,after}/scripts/friday-operator/run-checks.py`，另附 `run-checks-vs-a20.patch`。
  - **沒有**覆寫本分支工作樹的 source；
  - 沒有碰 Root 分支、CI、VM、runner、systemd、SOURCE28、Native6、tests、pins 或 workflow。
- **回滾：** 換回 a20 原本的 bytes 即可。

## 1. 因果

1. CI runner 對 job 宣告 `TMPDIR`／`TMP`／`TEMP=/srv/jcv-p3-ci/job/tmp`（同時設 `PrivateTmp=yes`）。
2. `run-checks.py` 傳給 child 的 env 只去掉 `GIT_*`／`PYTHON*`（`:84`），所以 child 繼承了這個 `TMPDIR`。
3. 原件 fixture（SOURCE28）用 `tempfile` 的預設目錄建立 `SYNTHETIC-*` parent，於是它落在 `/srv/...` 底下。
4. child 中既有的 `fixture_owner_runner`（`:28-36`）要求 parent 位於實體 `/tmp` 或 `/var/tmp` 之下、名稱以 `SYNTHETIC-` 開頭、屬於自己的 uid、mode 0700，並帶原本的 marker。parent 在 `/srv` 底下，所以 binding 的 3 個測試在進入原斷言之前就拒為 `SYNTHETIC_OWNER_SCOPE`。
5. binding 失敗後，`main` 以 `SystemExit` 結束，transaction 套件根本沒有執行。

## 2. 修正（patch：+3／−0）

```diff
     env={k:v for k,v in os.environ.items() if not k.startswith(('GIT_','PYTHON'))}
+    # Child-only: the original SYNTHETIC owner fixtures accept only a private
+    # parent under physical /tmp; the runner's own TMPDIR stays untouched.
+    env.update(TMPDIR='/tmp',TMP='/tmp',TEMP='/tmp')
```

| 檔案 | sha256 | blob |
|---|---|---|
| a20 原件 | `e31fd755542ac12a0bbbbbc25a154143293e39bdacd37ebd7245eeaa30a0f3ca` | `34d56a5` |
| after | `4b41572ed27104b9956a5c9d3d607126b1de9a4bf8e803a02450685260f2e7b6` | `5ab22d0` |

- **保留不變：**
  - `CHILD` 字串逐 byte 不變，包括 guard 的條件、宣告的 SYNTHETIC owner，以及「真 OS identity 前後必須相等」的檢查；
  - 子程序以 `-I -B` 執行，`GIT_*`／`PYTHON*` 仍被去掉；
  - 外部 import 檢查與 artifacts 的輸出都不變；
  - 沒有 skip，沒有新增 CLI，也沒有偽裝 UID。
- **只影響 child：** 修改只作用在傳給 child 的 env。parent 自己的 `TMPDIR` 不變，`TemporaryDirectory` 照原樣自行清理。CI 上的 `PrivateTmp` 讓 `/tmp` 仍是私有的。
- **曾考慮的替代做法：**
  - 只覆寫 composed 兩個套件：evidence 套件的 `SYNTHETIC-r18-gate-*` 在兩種 `TMPDIR` 下都會通過，所以統一覆寫比較簡單，也不會擴大範圍。
  - 在 `CHILD` 中設 `tempfile.tempdir`：會改到 guard 所在的字串，所以不採用。
- **不需要 repin：** `run-checks.py` 不在 `SOURCE.json`、`NATIVE-SOURCE.json` 或 runtime manifest 中。它只以指令字串的形式出現在 `REQUIRED_COMMANDS`（`native_trust.py:41`），內容不受 pin。整合與 release rows 由 Root 負責。

## 3. 前後實證（本 cloud 容器，`raw/ci-synthetic-temp/`）

**共同條件：**

| 項目 | 值 |
|---|---|
| 執行身分 | 真 nonroot uid／gid 1001:1002（`setpriv --reuid=1001 --regid=1002 --clear-groups --reset-env`） |
| env | `HOME=/tmp/rc/home`，`PATH=/usr/bin:/bin` |
| 指令 | `/usr/bin/python3 -I -B scripts/friday-operator/run-checks.py`，cwd 為私有 a20 checkout |
| 繼承的暫存目錄 | `TMPDIR`／`TMP`／`TEMP` 指向 **`/tmp` 之外**的 `/srv/rc-job/tmp`，屬於 1001、mode 0700，內有一個 sentinel 檔 |
| 觀測方式 | 執行期間以 5 ms 輪詢記錄所有 `SYNTHETIC-*` parent 的路徑、uid、mode 與 marker |

argv、stdout、stderr、結果、觀測紀錄與 source 檢查，各 case 都完整保存在 `case-*/`。

| case | 結果 | 測試 | fixture parent |
|---|---|---|---|
| **before**（a20 原件，繼承 `/srv` 的 TMPDIR） | exit 1，1.7 s | evidence 71 OK；binding 5 個中 **3 errors**（`SYNTHETIC_OWNER_SCOPE`）；transaction 沒有執行 | 10 個都在 `/srv/rc-job/tmp`，0700，uid 1001 |
| **after**（繼承 `/srv` 的 TMPDIR） | exit 0，104.8 s | **71 + 5 + 3 = 79 全 OK**，0 skip | 16 個都在**實體 `/tmp`**（realpath 相同），0700，uid 1001，6 個帶 `SYNTHETIC\n` marker；結束後 `/tmp/SYNTHETIC-*` 已全部清掉；**繼承的目錄完全未被動過**（前後 `ls` 相同） |
| **mutant**（after 拿掉覆寫那一行） | exit 1 | 回到 binding **3 errors**，與 before 是同樣的 3 個測試名 | — |
| **after-tmp**（繼承的 TMPDIR 本來就是 `/tmp`） | exit 0，108.0 s | 71 + 5 + 3 全 OK | — |

（我第一次做 before 時，把繼承目錄放在 `/tmp/rc/job-tmp`。它本身就在 `/tmp` 之下，所以原件也通過；那次不能代表 CI 的情況，已改用 `/srv` 重做，不採用。）

- **guard 仍會拒絕**（`guard_probe.py`）：probe 用 `ast` 讀出 after 檔中原樣的 `CHILD` 前段，執行並安裝 guard 後，對刻意構造的 fixture 呼叫它（`guard-probe-after.json`）：

| 構造 | 結果 |
|---|---|
| parent 在 `/srv`（`/tmp` 之外） | `SYNTHETIC_OWNER_SCOPE` |
| parent mode 0755 | `SYNTHETIC_OWNER_SCOPE` |
| parent 名稱沒有 `SYNTHETIC-` 前綴 | `SYNTHETIC_OWNER_SCOPE` |
| marker 內容錯誤 | `SYNTHETIC_OWNER_SCOPE` |
| marker 是 symlink | `SYNTHETIC_OWNER_SCOPE` |
| 正確的 `/tmp` fixture | 通過 guard，之後原 constructor 因 probe 沒給參數而 TypeError，與 guard 無關 |

- **SOURCE28：** 每個 case 結束後，`SOURCE.json` 都是 `6e78ef80…`，28 個檔沒有 drift，`nativeAllowed=False`、`formal=False`（`case-*/source-after.txt`）。
- 我沒有重跑 20 個 native suite，也沒有重跑完整的 Node 測試。

## 4. 界線與未完成

- 本環境沒有 systemd 的 `PrivateTmp`，我的 `/tmp` 是容器共用的；CI 上是 service 私有的 `/tmp`。
- Python 版本與 CI 可能不同；transaction 套件約 102–108 s。
- 同一棵樹的第三輪完整 CI 由 Root 在本輪結束後安排。
- 若出現真正的新功能失敗，保留負例，再交窄範圍的原因。
