# JP-74 清單第 1、2、5 項收據（JP-83）

執行時間：2026-11-25（三）12:13–12:15（Asia/Taipei），開發機 jcv-code-dev。
授權：本人 11/25「准整週授權 1、2、3」，第 2 項即 JP-74 清單第 1、2、5、8、9、10 項；本票只做第 1、2、5 項。
依據：[JP-74 盤點報告](jp74-p3-uncommitted-inventory.md)的勾選清單與 C 類表。

## 結論

- 草稿 PR #117、#70 已關，分支與內容都還在 GitHub。
- 主工作目錄丟掉 3 筆可丟的檔，未提交筆數 165 → 162，其餘 264 個檔的內容前後逐檔相同。
- **JP-74 報告沒有逐檔 sha256。** 票上要我拿報告裡的 sha256 比，但報告、它的驗收頁、PR #171 都沒列這 3 檔的值。報告寫的是「267／267 與 GitHub 備份相符」，所以改成重做同一個比對，再加驗報告描述的內容特徵；沒有任何一項對不上，才動手。

## 第 1、2 項：關 PR

| PR | 狀態（關閉後讀回） | 關閉時間（UTC） | 留言 | 分支 head（GitHub 讀回，未變） |
|---|---|---|---|---|
| [#117](https://github.com/qw2811569/jcv-podcast/pull/117) | CLOSED | 2026-11-25T04:14:51Z | [留言](https://github.com/qw2811569/jcv-podcast/pull/117#issuecomment-7152666888) | `feat/p3-postrecord-correction-20261106`／`0398c033b3fa9d6d83dd85295467ff4aacca8f11` |
| [#70](https://github.com/qw2811569/jcv-podcast/pull/70) | CLOSED | 2026-11-25T04:14:56Z | [留言](https://github.com/qw2811569/jcv-podcast/pull/70#issuecomment-7152668030) | `codex/55-lane-5-continuity`／`70a4a32afa8110b77261b7e3d0b6dccf9fba4451` |

兩個都用 `gh pr close <號> --comment`，沒有 `--delete-branch`。留言原文：

> **#117**：關閉（JP-83；依 JP-74 盤點清單第 1 項，本人 2026-11-25 核准）。理由：錄後逐字稿的做法，本人 11/19 已改成「未校對直接寫進 Notion 頁尾」，這件事已由 #157（JP-58）做完，這個 PR 的 app 校對＋relay 路線已被取代。分支和內容都保留，沒有刪。

> **#70**：關閉（JP-83；依 JP-74 盤點清單第 2 項，本人 2026-11-25 核准）。理由：這是 10/31 的唯讀稽核，可用的盤點已由 #101 的 R18 審過並收下。關掉不等於決定「A3／A2 策略結算」做不做；R18 寫的是另開實作票，要做再另外說。分支和內容都保留，沒有刪。

## 第 5 項：丟 3 筆可丟的檔

### 備份與比對（丟之前）

備份位置：`/home/chenkuichen/app/jcv-podcast/.tmp/jp74-discard-backup/`（保留原路徑，附 `SHA256SUMS`）。在該資料夾跑 `sha256sum -c SHA256SUMS`，3 個都 `OK`。

每個檔的「主工作目錄現檔、備份、備份清單、GitHub 備份」4 個 sha256 都相同。GitHub 那份是用 `gh api` 直接從遠端讀的，不是讀本機 ref：`refs/backup/jcv-code-dev-20261122/snap/jcv-podcast` ＝ `eb27d3f2abe7b0484524e356eb20ede9e4918ef6`。

| 檔 | sha256（4 處相同） | git blob（現檔＝GitHub 備份） |
|---|---|---|
| `podcast/ep46/published-calls.json` | `ebf838a6a945fd52a44d9121e298f517a5e37cf2dde1bf5a4164ed649d3dbe65` | `7602ea4a1af019b47f9869f4c9e600a133ad145a` |
| `docs/runbooks/podcast-old-flow-timers-codex73-r2.md` | `e69195ea80e70ad9e009278eebe74c73b54c11a0cf23df409c04d0859cad1a35` | `b5bea9302abe7c09e1d1d325ca7372178ab05b36` |
| `podcast/review/system-completion-2026-10-26/desktop-ready/bridge-exec.mjs` | `deadf1ff0c3f0d53ea7a1476a287793dfd3e8db6b83f50442c3fe843439a6c8e` | `487f89dfa9849f0a5da120f097dae48d8e37fb8a` |

`published-calls.json` 另與 GitHub 的 `refs/backup/jcv-code-dev-20261122/stash/0`（`eb715e383a7a3b0222ddce1658d1175659e71432`）比對，blob 也相同。

JP-74 報告的內容描述，逐項重驗都成立：

- `published-calls.json` 整檔一行，`published_at` 是 `2026-08-14T12:00:00.000Z`；HEAD、release、預設分支三處的版本都是 `69ee44c2`。
- `bridge-exec.mjs` 的內容在 release 歷史：`e6f2a2ee` 的 `podcast/tools/lib/drive-session/bridge-exec.mjs`。
- `codex73-r2.md` 是 STOPPED 紀錄；取代它的 `docs/runbooks/podcast-retired-schedules-g15.md` 在 release。

三個檔的修改時間都是 2026-11-13 23:59:37，早於 JP-74 盤點（11/24），動手時也沒有程序開著它們。

### 動作與結果

1. `git restore --worktree -- podcast/ep46/published-calls.json`：還原後 blob `69ee44c25476adc06b04b49fcf67b4248d3aa5b5`，等於 HEAD `8ceef5a8`。沒有 commit、沒有 stage。
2. 刪除上表另外 2 個未追蹤檔。

| | 動手前 12:13:39 | 動手後 12:14:33 |
|---|---|---|
| `git status --porcelain \| wc -l` | 165 | 162 |
| 未追蹤資料夾展開後的筆數 | 267 | 264 |
| `podcast/ep46/published-calls.json` | ` M` | 乾淨 |
| `docs/runbooks/podcast-old-flow-timers-codex73-r2.md` | `??` | 不存在 |
| `podcast/review/system-completion-2026-10-26/desktop-ready/bridge-exec.mjs` | `??` | 不存在 |
| staged 內容 | 無 | 無 |
| HEAD | `8ceef5a8` | `8ceef5a8` |

前後清單相減，少的剛好是這 3 行，沒有多任何一行；其餘 264 個未提交檔的 sha256 前後全同。`SKILL.md`（`bae87ec4…`）與交付看板（`a9937a43…`）沒動，屬第 7 項。

## 要復原時

- PR：`gh pr reopen 117`、`gh pr reopen 70`。
- 檔案：從備份資料夾依原路徑複製回去，或從 GitHub 的 `refs/backup/jcv-code-dev-20261122/snap/jcv-podcast` 取。備份資料夾在 `.tmp`（git 忽略），日後清 `.tmp` 會一起消失，GitHub 那份不受影響。

## 過程中的三個失誤與一個發現

- **提交這份收據時，`git commit` 自動觸發了背景 gc**（12:16，本票 worktree 的 `gc.log`）。JP-74 提醒第 13 項定案前不要跑 gc，我提交時沒關掉自動整理。查過：JP-74 點名的 7 個只在本機的 commit（`b7cc5046`、`1dd889b9`、`123e822b`、`ea566bfd`、`16e69c20`、`e31e6f50`、`a5529f26`）都還在，`git fsck --connectivity-only` 沒有錯誤；其餘 22 個 JP-74 沒列 SHA，沒辦法逐一核。同一天其他票的 worktree 在 11:50、11:55、12:09 也各觸發過一次。這次清掉了哪些沒人指到、又超過兩週的物件，git 沒有留紀錄，無法列出。之後的提交都改用 `git -c gc.auto=0 -c maintenance.auto=false`。

- 比對第一次跑出 STOP，是我的檢查寫錯 commit（用了只在預設分支的 `fc15f652`）；查 release 歷史後改用 `e6f2a2ee`，重跑 PASS 才動手。STOP 當下沒有丟任何東西。
- 丟完後第一次跑 `sha256sum -c` 失敗，是在錯的資料夾執行；換到備份資料夾後 3 個都 `OK`。
- `docs/runbooks/ep68-drive-agent-route.md` 第 7 行提到 `desktop-ready/bridge-exec.mjs`，JP-74 沒列到。這是 10/30 EP68 的一次性路線，這個檔從來沒進版控；現行程式（`drive-cycle.py` 第 1407 行）用的是 `podcast/tools/lib/drive-session/bridge-exec.mjs`，不受影響。文件本票沒改。

## 沒做、沒證明

- 沒做第 3、4、6–13 項；沒刪分支、沒 force push、沒碰正式機。
- 「沒人用那 2 個檔」依據是 release 全樹、主工作目錄 HEAD、user systemd、`~/.local/bin`、`~/.local/share/jcv-podcast`（限常見副檔名）的引用搜尋，以及當下沒有程序開著；沒查遠端機器或 Mac。
- `published-calls.json` 是測試殘留仍是 JP-74 的推定，本票沒有重跑測試重現。
