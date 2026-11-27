# JP-93：EP70、EP72、EP74 開獎名單核對

2026-11-27（台北時間）。以 release `bd314edc` 和已留存的正式機唯讀快照為準。**三集都缺件，這次沒有一集可入帳。** 缺檔不等於當時沒公開，也不能拿節目已上架來證明卡④已公開。

| 集數 | 結論 | 查到的證據與缺件 |
| --- | --- | --- |
| EP70 | **缺件** | Repo 留有 r4 口播稿原始 bytes。稿裡把長榮航、遠傳明說成第一輪掃描，正式名單若有變動要以入帳版為準，不能把這兩檔當成定案。11/13 快照拿到 `ep70/deliverables.json`，裡面列了卡④路徑，但該 HTML、排行 PNG 和 `card-data.json` 都被標為缺檔，`published-calls.json`、`frozen-calls.json`、`forecast-contracts.json` 也缺。沒拿到正式錄音綁定，無法把稿、實錄、卡面逐檔對上。 |
| EP72 | **缺件** | 11/13 快照和 11/20 快照都標 `ep72/published-calls.json` 缺檔。11/20 有 `biaotai-raw-scan.json` 及完成收據和 `friday-release-route.json`，但缺卡④原件、錄音稿原件及錄音綁定；凍結名單與契約也被標為缺檔。掃描完不代表卡④有定案名單。 |
| EP74 | **缺件** | 11/27 02:15 的 EP76 快照也讀了前一個週五集的部分來源：讀到 `ep74/friday-release-route.json`，明列 `published-calls.json`、`frozen-calls.json`、`forecast-contracts.json`、`下週族群風向/card-data.json`、`recording-binding.json`、`transcript-authority.json` 缺檔。快照沒帶回卡④ HTML／PNG 或錄音稿原件，未知是否另存。 |

主工作樹及本票 worktree 都沒有 `podcast/ep70`、`podcast/ep72`、`podcast/ep74` 目錄；`git ls-tree -r` 在 release 基準也未列出這三個路徑。另有可追溯的 EP70 稿件：[`podcast/tools/fixtures/fixed-units/ep70-r4.md`](../../podcast/tools/fixtures/fixed-units/ep70-r4.md#L49-L64)，SHA-256 `29ea560a961188ccc4e382ddd1947163ac8a9f57c9c454a3843ecdb96ed8a462`，與同目錄 `provenance.json` 的 Drive 原始下載相符。[JP-58 的 11/19 紀錄](jp58-prod-transcript-notion-runbook.md)第一節另外保留 EP70 已有 Notion 逐字稿的線索；本票沒有取得那份原件，也沒把這份 r4 當成已綁錄音的逐字稿。EP70 稿裡的「上禮拜五開獎」是前一集的名單，不是 EP70 自己的卡④。

## 正式機證據到哪裡

11/27 續查已把工作樹 rebase 到含 #189 的 release `b3ae4701`。該版 `AGENTS.md` 已補上 Mac 唯讀例外；施工單也已澄清，既有 [`bridge-exec.mjs`](../../podcast/tools/lib/drive-session/bridge-exec.mjs#L42-L45) 內部用 `/usr/bin/sudo -n` 啟動唯讀 reader，不是這次的阻點。本工作階段載入的規則仍要求先通過共用環境檢查，14:11 再查，`AI_CONTEXT.md` 與 `shared-context.py` 仍讀不到。**本次沒有連正式機，正式讀取 0、正式寫入 0，沒有新的 `READ_ONLY` 收據。** 下表仍是歷史快照，三集現況尚未確認。

| 歷史證據 | 原件位置與 SHA-256 |
| --- | --- |
| 11/13 EP72 快照（15:55）；核對 EP70、EP72 | `state/jcv-podcast/drive-feed/runs/2026-11-13-fri-1/20261113T073501096718Z/05-snapshot-plan.json`，`253f174f6049695574f2e277752faa21b6aff1f4b3246456ce0f96d7aa1165a6`。同目錄的 `05-snapshot-transport.json` 記 `exitCode: 0`、`writes: 0`、`models: 0`。 |
| 11/20 EP74 快照（18:40）；核對 EP72、EP74 | `state/jcv-podcast/drive-feed/runs/2026-11-20-fri-2/20261120T104002903180Z/01-snapshot-plan.json`，`a7d334c566428943c7a3957bce92ef966d7389ed39d8d4c6b8944c5a0b44a42a`。同目錄的 `01-snapshot-transport.json` 也記 `exitCode: 0`、`writes: 0`、`models: 0`。 |
| 11/27 EP76 快照（02:15）；核對 EP74 | `.tmp/ci-tmp/ep76-probe-0215/ep76-formal.json`，`cd9bb12d1e6da9f7ccd57a699ffeec0858139a4096c29f8ccf2124027e3a8f71`；同目錄 `ep76-formal-transport.json` 記 `exitCode: 0`、`writes: 0`、`models: 0`。 |

11/13 與 11/20 原件取自 [GitHub Release `data-archive-20261122`](https://github.com/qw2811569/jcv-podcast/releases/tag/data-archive-20261122) 的 `podcast-runtime-data.tar.zst`，已按 Release 附的 SHA-256 驗包。11/27 的產物可對照既有 [`read-drive-formal-inputs.mjs`](../../podcast/tools/read-drive-formal-inputs.mjs) 與 `lib/drive-session/formal-reader.py`：先確認要讀的路徑與 SHA，分批讀原始 bytes，最後再核 SHA；成功狀態為 `READ_ONLY_COLLECTED`。只把 `gaps`／`card_gaps` 明列 `:missing` 的路徑記為該次缺檔，沒被取回的其他路徑仍是未知。

## 總帳收了哪些集

正式機的完整集數**查不到現況**。上面快照只涵蓋各次的指定集和部分前集，不是總帳全量盤點。以下是本次能逐檔核對的 release 基準，不能當成正式機清單：

| 口徑 | Repo 裡有的集數 |
| --- | --- |
| 名單 `ep*/published-calls.json` | EP38–60 的偶數集。 |
| 計分來源 `ep*/scoring-population.json`，是 `calls-stats` 直接讀的檔 | 開獎集 EP40–60 的偶數集，對應點名集 EP38–58 的偶數集。 |
| 凍結 `ep*/frozen-calls.json`／契約 `ep*/forecast-contracts.json` | 凍結：EP34、EP38–60 的偶數集；契約：EP40–60 的偶數集。 |
| `podcast/tools/biaotai-history.json` | `weeks` 是 EP36–58 的偶數集和 EP62；沒有 `owner_ruled_cards` 或 `owner_ruled_results` 陣列。SHA-256 `3ff378821a6cbe7d1bd7b731989bc4b5493ebea0be6ab7f2058e5607352359e2`，與 Release 封存的 **vm-wakeup runtime** 副本相同，不是正式機現況。 |

## 怎麼續查

[R075／R076](../../podcast/decisions/owner-rulings.jsonl#L73-L74) 的判法是看「下週族群表態」卡④排行的個股，不等 IG，網址留空。稿子若也明講同一份個股名單，就和卡④對代號及歸類；〈下禮拜的排序〉講的是編輯取向，族群順序不同不算衝突。這三集都還無法做完逐檔核對。[EP66／68 第一輪](2026-10-31-codex52-ledger-entry.md)、[重查](2026-10-31-codex56-ledger-retry.md)也說明：有名單仍可能缺原卡、有效定案／掃描／契約，或被既有程式擋下；EP68 的候選檔不能當凍結原件。

下一步在已載入 #189 例外的 Mac 工作階段，或由符合共用環境前置條件的操作人員走既有 Bridge，避開週三、週五 15:00–19:30。要查三集的卡④、錄音稿／綁定、名單／凍結原件，以及總帳的計分來源、各集 canonical 和 history（含本人裁示附錄），並記錄 `READ_ONLY`、`writes 0`。拿到原件先核 SHA、逐檔核對並確認現行正式入口接受該集，才另票沿 `freeze-published-calls` → `verify-published-calls` → `calls-stats` 辦理。[既有入帳命令和前置條件](2026-10-31-codex58-owner-ruled-ledger-mode.md#新-cli-與正常流程)是 EP66／68 的先例，不能直接代入這三集。這次沒有可入帳集數，不提供可直接執行的補登命令，不補造日期、數字或事前凍結；也沒執行任何入帳工具。
