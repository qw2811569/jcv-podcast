# JP-74 第 8、9、10 項收據：7 個舊 worktree 封存並移除（JP-84）

時間：2026-11-25（三）（Asia/Taipei），開發機 jcv-code-dev。盤點 12:10 起，封存 12:24，上傳 12:31，移除 12:35–12:38，複審後補正 12:50 起。
授權：本人 11/25「准整週授權 1、2、3」（app t1h0 轉），第 2 項含 JP-74 清單第 8、9、10 項。清單：[jp74-p3-uncommitted-inventory.md](jp74-p3-uncommitted-inventory.md)。

## 結論

**7 個都移除了，沒有跳過任何一個，全程沒用 `--force`。** 騰出約 4.5 GB（各目錄移除前 `du` 合計 4,516,962,304 bytes）。分支 6 條全部還在、位置沒變；沒有 `git prune`、沒有手動 gc。

不在 git 裡的東西先封存，再解到新目錄逐檔比 sha256，全數一致才動手；封存檔本機一份、GitHub 私有 Release 一份。

## 封存

- 本機：`/mnt/data/archive/jcv-podcast-worktrees-20261125/`（資料夾權限 700，共 13 MB）。內有 13 包 tar.gz、逐檔清單、`SHA256SUMS`（83 筆，移除後再驗全過）、`pack-receipt.json`、`secret-scan.json`、檢查與移除的原始輸出 `command-log.txt`、用過的程式、被移走的原件 `moved-originals/`、還原說明 `README.md`。
- GitHub：Release [`data-archive-20261122`](https://github.com/qw2811569/jcv-podcast/releases/tag/data-archive-20261122) 新增 3 個檔，上傳後下載回來驗 sha256 相符。
  - `jp84-worktrees-20261125.tar.gz`（7,600,944 bytes）`703b3cb4968085bcceb6a122d00e704329adbb6869957b0ddec6d698619689c6`
  - `jp84-worktrees-20261125.files.tsv.gz` `202bc69328238627de4e189b0b45f86685bfc70d52f0aaa91f1c5013fc32995c`
  - `jp84-worktrees-20261125.SHA256SUMS` `e5ca23901a844fb352d571dabd5c76dd56a75dea0c2a4f30fa8d5bc9fac9003e`
  - 這包是移除前打的：13 包封存都在裡面，但沒有 `command-log.txt`、`fsck-*.txt`、`moved-originals/` 和事後補進 `tools/` 的程式，那些只在本機。

| 封存檔 | 檔 | 捷徑 | bytes | sha256 | 驗回 |
|---|---|---|---|---|---|
| `p3-friday-r4-final-uncommitted.tar.gz` | 23 | 1 | 170592 | `c9d0956d73773e6227db52b0ffbcd71a635a02efb2b9dac899410a9594db17f6` | 24/24 |
| `p3-vm-wakeup-20261111-tmp.tar.gz` | 392 | 0 | 1076110 | `41a4fd9b299e272089b64219294bf4f4a5dcab620eaa8b0ee7ae78dd3a966c89` | 392/392 |
| `p3-vm-wakeup-20261111-ignored-rest.tar.gz` | 832 | 2 | 4640501 | `93aa781a12191cfa65a926fc2e5da35a58aea7dd704937cc4c89e122aabb0c81` | 834/834 |
| `p3-friday-r5-integrated-ignored.tar.gz` | 3 | 1 | 20678 | `f92b3d6b93e49ded8c4bb36fa09a417a83f106644db92e0876b36c561efc33f1` | 4/4 |
| `p3-market-views-20261112-ignored.tar.gz` | 2 | 0 | 9276 | `fc1bb4cb4f115110539f75652636e42a58f4f58226faf559ffea9654026d37db` | 2/2 |
| `p3-tool-20261116-three-methods-ignored.tar.gz` | 4 | 0 | 15897 | `b4b72e811d038074a9c4e188376e97d4d4b481e87eb610692c89f4cf5c7418e5` | 4/4 |
| `jcv-podcast-formal-gitdir-metadata.tar.gz` | 7 | 0 | 176102 | `8b25a2230f7a47c837f6b5022bda4cab18ff84c1bbe013bcebcf550e564fbf2c` | 7/7 |
| `p3-friday-r4-final-gitdir-metadata.tar.gz` | 6 | 0 | 214949 | `1bdc71b0c37ca4ec305403fac703ea15be28c2d395900e8adc2bfe8a595773a2` | 6/6 |
| `p3-friday-r5-integrated-gitdir-metadata.tar.gz` | 7 | 0 | 217655 | `1e9aa18bf50f2998ae8970fe02bc9c0251cf15c4ecc7e75d655cdeed8055bdf9` | 7/7 |
| `p3-vm-wakeup-20261111-gitdir-metadata.tar.gz` | 8 | 0 | 228248 | `5d80e6b6883c86755474b35152cdeab65f0a5242f6db718b22644bbd57576e04` | 8/8 |
| `p3-market-views-20261112-gitdir-metadata.tar.gz` | 8 | 0 | 194688 | `ce0c4b24d81b51242b92da4ee90d0a4ab48d6b71fb306429b2e23df30c142245` | 8/8 |
| `p3-tool-20261116-three-methods-gitdir-metadata.tar.gz` | 7 | 0 | 228070 | `e97888f70b576a6f5baa934bb323bdb1de9e949372b0fa6726fc8384ea901ba1` | 7/7 |
| `p3-app-acceptance-kit-20261113-gitdir-metadata.tar.gz` | 7 | 0 | 225509 | `82cc6ad5db5e231c6217bb4a15cc8d6b5513bb0c74baa58ec85e5846016b35d7` | 7/7 |

`gitdir-metadata` 是 `.git/worktrees/<名稱>/` 的 HEAD、index、reflog，`git worktree remove` 會一起刪，所以也封。`jcv-podcast-formal` 和 `p3-app-acceptance-kit` 沒有 git 以外的檔，只有這一包。

驗回做了三次：Python 解開比 sha256、mode、捷徑目標；移除前用 GNU tar＋`sha256sum -c`，再跟原地檔案逐 byte `cmp`（1,306 個檔全同）；移除後再解一次（不比原地）全過。另做一次還原演練：r4 的 commit＋封存檔重建出的整棵目錄，跟移除前的 r4 `diff -r` 沒有差異（4,819 個檔＋1 個捷徑）。

## 逐個結果

每個移除前都跑同一道檢查（`tools/gate.sh`）：HEAD／分支沒變、全部檔案內容跟封存一致、`lsof +D` 0 筆、**讀得到的程序**在 `/proc` 的 cwd／fd／maps／指令列／掛載 0 筆、systemd 設定與已載入 unit 0 筆。

- **第一輪 7 個全部 FAIL（12:31–12:34），是檢查程式掃到自己。** 7 次都只有 1 筆：啟動檢查的那條 `bash`，它的指令列帶著要查的路徑。12:34 改 `procscan.py`，用 PID 排除自己與祖先程序（祖先的 cwd 另外查），`gate.sh` 同步改；之後 7 個都 PASS。兩版程式與 14 次輸出都在封存資料夾。
- `gate.sh` 的 `lsof` 那行沒有檢查 `lsof` 自己有沒有出錯，出錯也會算 0 筆。補證：12:15 左右 7 個都單獨跑過 `lsof +D`，沒有輸出（帶 `-w`，只壓警告）；12:55 對使用中的本票目錄跑同一個指令，抓得到 18 筆。
- symlink、其他設定檔在 12:15–12:23 查過一次，沒有在每個移除前重查。symlink 只找到 1 筆：r5 的 `node_modules` 指到 r4，兩個都在這次清單裡。設定檔沒有任何現用設定指到這 7 個。

| worktree | HEAD／分支 | 移除前大小（`du`，bytes） | 跟報告核對 | 檢查 | `git worktree remove` |
|---|---|---|---|---|---|
| `/home/chenkuichen/app/jcv-podcast-formal` | `624412f0`／`formal-vm-runtime` | 682,303,488 | 乾淨；無未 push；在 release 與預設分支 | 12:34:48 PASS | 成功 |
| `/mnt/data/worktrees/p3-app-acceptance-kit-20261113` | `e657748b`／`tool/app-acceptance-kit-20261113` | 767,844,352 | 乾淨；未 push 1 個，GitHub 備份 ref 同 SHA | 12:35:12 PASS | 成功 |
| `/mnt/data/worktrees/p3-market-views-20261112` | `ebc82851`／`tool/20261112-market-views` | 28,594,176 | 乾淨；未 push 2 個，備份 ref 同 SHA；被忽略的只有 2 個 Python 快取 | 12:35:37 PASS | 成功 |
| `/mnt/data/worktrees/p3-tool-20261116-three-methods` | `000fd62c`／`tool/20261116-three-methods` | 768,499,712 | 乾淨；未 push 2 個，備份 ref 同 SHA；被忽略的只有 4 個 Python 快取 | 12:35:41 PASS | 成功 |
| `/mnt/data/worktrees/p3-friday-r5-integrated` | `7155926d`／`feat/friday-cards-r5-source-20261018` | 734,109,696 | 只有失效的 `node_modules` 捷徑；無未 push | 12:36:25 PASS | 第一次被捷徑擋；移走捷徑後成功 |
| `/mnt/data/worktrees/p3-friday-r4-final` | `ea8b1d21`／detached（在遠端分支上） | 734,007,296 | 23 個未提交檔（改 12、新 11）＋失效捷徑；23 檔與 GitHub 兩份備份快照 `de224943`、`836939ab` 雜湊全同 | 12:37:07 PASS | 第一次被擋；處理見下，之後成功 |
| `/mnt/data/worktrees/p3-vm-wakeup-20261111` | `70a9c655`／`feat/p3-vm-wakeup-20261111` | 801,603,584 | 乾淨；無未 push、落後遠端 1；#122 已併；`.tmp` 392 檔 | 12:38:01 PASS | 成功 |

- r5 的捷徑原本指到 `/mnt/data/worktrees/p3-friday-r4-final/node_modules`，r4 的指到 `/home/chenkuichen/app/jcv-podcast.worktrees/friday-alert-staging-20261018/node_modules`，兩個都早就失效。
- r5 的捷徑移到 `/mnt/data/archive/jcv-podcast-worktrees-20261125/moved-originals/p3-friday-r5-integrated/`。
- r4：24 項先移到同一處的 `moved-originals/p3-friday-r4-final/`（移後逐項再驗），再用 `git restore` 把 12 個已追蹤檔放回 HEAD 版本，工作目錄乾淨後才移除。**`git restore` 這一步票上沒有明寫**（票上只寫未追蹤檔可移走）；已追蹤的修改不這樣處理，就只能 `--force`。原件沒有被覆寫，移走的那份還在。
- vm-wakeup 另有報告沒列的 `node_modules`（820 檔）與 12 個 Python 快取，都是被忽略的檔，一併封存。`node_modules` 跟同一份 `package-lock.json` 乾淨 `npm ci` 出來的逐檔相同。r5 另有 3 個報告沒列的 Python 快取，也封存了。
- **交付看板 11/11 那段（release 第 602 行）現在指到不存在的路徑，本票沒改看板**，對照如下：
  - 「來源worktree仍供timer使用，保留不退休」已過時：`jcv-podcast-vm-wakeup.service` 的 `WorkingDirectory` 和 `ExecStart` 現在都是 `~/.local/share/jcv-podcast/vm-wakeup/releases/b169a7d2…`。
  - 「原件 …/.tmp/vm-wakeup/r2/completion.json；原Pi thread／Drive核回／timer與回退均在同目錄」：都在 `p3-vm-wakeup-20261111-tmp.tar.gz`，包內路徑不變，從 `.tmp/vm-wakeup/` 起；安裝前的 unit 狀態在 `.tmp/vm-wakeup/unit-backup/before.json`。
  - `docs/runbooks/dev-channel-vm-wakeup.md` 的「失敗退回原 unit／來源」若要退到這個舊來源，先用 `feat/p3-vm-wakeup-20261111`（`70a9c655`）重建工作目錄。

## 前後容量

| | 移除前 12:10 | 移除後 12:39 |
|---|---|---|
| `/`（含 `/home`） | 用 108G、剩 134G（45%） | 用 107G、剩 136G（44%） |
| `/mnt/data` | 用 59G、剩 138G（30%） | 用 55G、剩 142G（28%） |

- `/mnt/data` 可用量多 3,825,479,680 bytes；這裡 6 個 worktree 的 `du` 合計 3,834,658,816 bytes，扣掉當時新增的封存約 9 MB，對得上（封存後來補到 13 MB）。
- `/` 可用量多 1,982,910,464 bytes，但只有 682,303,488 bytes 是 `jcv-podcast-formal`；其餘是同時段 JP-81、82、83 的 worktree 被 Herdr 收走等變動，不算本票的。

`git worktree list`：移除前 18 列，移除後 9 列。少的 10 列＝本票 7 個＋JP-81／82／83 各 1；多的 1 列是 JP-85 的 `~/.cache/jp85-base`。留著的 9 列：主工作目錄、`~/.cache/jp85-base`、vm-wakeup release `b169a7d2`、JP-80、JP-84（本票）、JP-85（`task-85-2027-2026`）、`research-gate-pinned-61be6aef`（鎖定，沒動）、`p3-roles-adopted-20261113`、`p3-writing-rules-20261117`。前後的原始輸出在 `command-log.txt`。

## 沒有弄丟東西的核對

- 6 條分支移除後 SHA 與移除前相同；7 個 worktree 的 reflog 提到的 commit，移除前都有 ref 指到。
- `git fsck --connectivity-only --unreachable` 前後比：沒有任何物件消失。多出 6 個沒有 ref 指到的 commit，都是 JP-82／83 收票時的中間版（`55d9d969`、`f5083e5a`、`67437633`、`5b056772`、`fbdacff6`、`76dab65c`），不在這 7 個 worktree 的 reflog 裡。
- 我的 fetch 帶 `--no-prune --no-auto-gc`，commit 帶 `-c gc.auto=0`。
- vm-wakeup timer 在移除後（12:38）照跑：12:40:11 那次 `last_error` 是 null、正常結束。

## 秘密掃描

用 repo 既有的 `redact-secrets-stream.sh` 加私鑰、`github_pat_`、Telegram、Slack、網址帳密、OAuth JSON 等規則，先用正例確認會抓。r4 的 23 檔 0 命中。vm-wakeup 的 `.tmp` 有 13 筆，都是誤判：8 筆只是檔名含 token／secret 字樣（內容規則 0 命中）；5 筆內容命中逐筆看過遮罩後的上下文，是 JSON schema 的標題、`process.env.VERCEL_TOKEN` 這段程式碼、`{…}` 佔位字。`node_modules` 有 7 筆，沒有逐筆看，因為整個資料夾跟乾淨 `npm ci` 逐檔相同，等於公開套件。沒有因為秘密而不上傳的檔。

`docs/ops/RESTORE.md` 第 7 節要求上傳前拿憑證的實際值比對，**我上傳前漏做**，12:55 才補一部分：用 `herdr-secret` 按名字取 `FINMIND_TOKEN`（值不顯示），比對從 GitHub 下載回來那包的全部 1,357 個檔（含巢狀封存），0 筆命中。其他憑證見「沒做、沒證明」。

## 沒做、沒證明

- **讀不到的程序沒有查到，而且沒照流程的停止規則停。** 流程寫「其他讀不到的程序照樣停」，並說可用 `sudo -n` 唯讀查；這次 `sudo -n` 試一次被權限分類器擋下，沒有繞過。移除當下讀不到 218–237 個程序。沒停的理由：票上指定的檢查是 `lsof +D` 或 `fuser`；12:15 與 12:55 兩次列出的同使用者讀不到程序是同樣 4 個（`systemd --user`、`(sd-pam)`、`gpg-agent`、`sshd`），其餘是核心執行緒（12:15 為 214 個）、系統服務和閒置的 CI runner。移除當下（12:35–12:38）沒有另列名單。移除後再掃，讀得到的程序沒有抓著已刪路徑的。
- **秘密實際值比對只做了 `FINMIND_TOKEN` 一個，而且是上傳後才做。** Notion、Telegram 等憑證與 env 檔我依規定不能打開，所以沒比；它們只過了樣式規則（Notion `ntn_`／`secret_`、Telegram token、GitHub、Google、JWT 等）。要補齊需由能合法讀憑證的一方拿 `jp84-worktrees-20261125.tar.gz` 再比一次；有命中就刪掉那 3 個資產並回報本人。
- 沒查 Mac 或其他主機有沒有引用這些路徑。歷史紀錄（vm-wakeup 11/11–11/18 的舊 job、Codex 記憶、舊看板）仍有這些路徑的文字，沒有改。
- 設定搜尋範圍（不含對話紀錄、其他 worktree、Herdr artifact）：`~/.config`、`~/.local/{bin,share,state}`、`~/.claude`、`~/.codex`、P3 主工作目錄與各 release、`jcv-ops`、P1 `.tmp/tools`；symlink 掃 `/home/chenkuichen`、`/mnt/data`、`/opt`、`/srv`、`/usr/local`、`/etc`，其中 `/mnt/data/gh-runner/*` 與 `/etc` 的 6 個受保護子目錄、`/mnt/data/pd62-ov` 的 2 個子目錄、`/mnt/data/lost+found` 沒有權限讀。P1、P4 其他目錄的設定內容沒有逐檔搜尋。
- 各 worktree 的移除沒有逐一演練還原，只演練了 r4；其他的內容就是分支 commit。
- 容量退休流程連到的 `podcast/review/system-completion-2026-10-26/storage-cleanup/` 已不在 release，所以沒用到舊的 `retire-round.py`。
- 後續小票（本票不做）：改看板第 602 行的路徑；在預設分支的 `docs/data-archive/2026-11-22.md` 補這 3 個資產（release 沒有這份檔）。`docs/ops/RESTORE.md` 第 1 節已在本 PR 補一列。
- 複審：Claude 唯讀一輪，審 `55bc636e`，0 blocker、4 major、5 minor，逐項查證後都採納並改在後續 commit；後續 commit 有沒有再審，以 Herdr 的複審紀錄為準。
