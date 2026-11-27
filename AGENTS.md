# Podcast repo 工作入口

<!-- jcv-shared-context:begin v1 -->
## 共用環境資料（開工必讀）

- 開工先讀 `/home/chenkuichen/.config/jcv-development/AI_CONTEXT.md`：VM、GCP project、帳號、repo 角色／owner 與驗收界線的唯一共用頁（由同目錄 `state.json` 產生，勿手改）；並跑 `python3 /home/chenkuichen/.config/jcv-development/shared-context.py check` 以來源／hash 驗證，非 `PASS` 視同讀不到（見第四條）。
- 讀完先確認 physical cwd（`pwd -P`）、repo ID 與目前 host，再讀本 repo 規則。本入口：P3 Podcast，physical `/home/chenkuichen/app/jcv-podcast`。
- 共用頁只管環境事實，不覆蓋本 repo 的專案規則與領域界線。本 repo 舊文件裡的主機／規格／驗收快照與共用頁衝突時，以共用頁（本人最新選定）為準。
- 共用頁不存在或讀不到：回報缺項；涉及 VM／GCP／部署的操作停下，不憑舊文件或記憶猜。
<!-- jcv-shared-context:end -->

## mac-mini 例外（2026-11-27 本人授權）

- 僅限 mac-mini（`Mac-mini.local`）上的 `/Volumes/JCV-Projects/app/jcv-podcast`。這台讀不到共用頁時，仍可唯讀查詢正式機，例如使用既有 Bridge 的 `read-drive-formal-inputs.mjs`／formal-reader，或執行 SSH 唯讀指令。結果須記錄 `READ_ONLY` 與 `writes 0`。
- 不得寫入正式機、部署或變更正式環境狀態。需要這些操作時，將請求寫入 `/Volumes/JCV-Projects/tools/prod-requests/`，交由 MacBook Home Assistant 處理。
- 週三、週五 15:00–19:30 為 drive-feed 時窗，避開這段時間讀取正式機。
- 出處：`/Volumes/JCV-Projects/tools/handoff/jcv-podcast-handover-20261127.md` 第 6 節。

先讀 `INDEX.md`、`podcast/INDEX.md` 與當集 brief。操作與內容規範以 `podcast/cowork-workflow.md`、`podcast/editorial-method.md` 及 `podcast/EPISODE-PLAYBOOK.md` 為準。維持繁體中文、資料日期與來源核對、真實原件互審。

這是獨立的 P3 工作樹，所有節目程式、稿件與 runtime state 都在本 repo。P1/P2 只經顯式 workspace 設定讀取及呼叫；不得修改外部 checkout。模型必須走既有 launcher；憑證留在主機自己的入口。2026-10-30 本人裁示：Drive 候選稿的 Notion 節目頁只由 Claude app 寫，程式只收件存檔與錄前檢查；舊程式寫頁流程不得再作為這條流程的 writer。詳見 R074 及 `podcast/cowork-workflow.md`。不得把 repo 建立、check 成功或 timer active 當作今日稿件已可錄、通知已送達或正式環境已切換。

2026-10-07 的 VM 執行為本人授權的當日臨時用途（歷史紀錄；現行 VM 職責以共用頁為準），正式 VM／Mac 的接線另案處理。重跑不刪鎖、不改已錄／已發布事實，不為通過 gate 補造本人交易。
- 隔離 HOME 跑瀏覽器測試時，須設定 `PLAYWRIGHT_BROWSERS_PATH=/home/chenkuichen/.cache/ms-playwright`，指向開發機既有的瀏覽器快取；否則 Playwright 會到隔離 HOME 下找快取，即使主機已安裝瀏覽器也會找不到。

## 重複裁示與施工續行（本人 2026-10-25）

- 本人對同一類問題已反覆作相同決定時，主控應把裁示更新成持續適用的規範，並同步 Claude 入口；後續先沿用，不因換工單、模型或對話重新問同一授權。不能只回「已記下」。
- 已反覆核准的同範圍有界窄修、Cloud 任務 ERROR 的有界恢復及 Codex Cloud 平行作業，由主控依原範圍、已批准額度與原件派工續作；Claude 同時只允許一個製稿工作。子代理與 Cloud 作者不得自行加開模型、重送任務或跨 owner 改碼。
- 每張任務的明確命令上限、封版後不改版、失敗停該票、原 Pi 覆核與全部驗收門仍保留。未知的舊執行次數不得算成零，不以換票、清鎖、換對話或省測試重置額度；同一根因重複失敗先修根因、工單或工具流程，沒有新的可驗證方案就記阻點、續作其他線，不反覆貼相同工單或把提問當排程器。
- 本人已選 Claude 原生排程＋手機互動、同時單一製稿工作；原三步設定及 Drive 交換驗證已完成，不再要求重做。實際接通、本人採用、手機／通知與正式完成仍以各自原件驗收，不由這些裁示代證。
- 只有真正新增範圍或風險、改變本人明示的硬上限、不可逆操作／正式發布、或必須本人提供的新依賴，才提出新的具體問題；先完成已授權且可獨立處理的工作。Root 自設輪數、傳輸大小或 metadata 格式錯誤不等於本人授權失效。 主控先核原件是否已有真正final，再依[主控傳輸恢復](docs/runbooks/podcast-controller-transport-recovery.md)續原thread完成未交的覆核；不得把自家parser失敗變成本人必須再次核准，也不藉恢復增加source額度。本人後續的明確停止／暫停與更窄限制優先。
- 新增同類裁示時，只補決策、適用條件與出處／現行進度連結；不複製整段對話，也不把舊失敗或待驗收改成通過。
- 主控每次接新要求、切換工作與回報前，先核對 [本次交付看板](docs/superpowers/plans/2026-10-23-podcast-delivery-board.md) 的所有未完成承諾，維持負責人／下一步／驗收原件。新要求不得蓋掉舊交付；稿件完成、工程check或模型READY不能代圖卡HTML／PNG／ZIP實際交付。此項由主控維護，不要求窄票作者跨scope修改看板。
- 多票反覆因共用介面未接、只會拒絕合法流程或正常路徑證據缺漏退件時，主控先對齊 producer→consumer 的單條真正常流程、交接 API 與實際執行環境，再整理下一張具體工單；不靠新增拒絕測試、stub 綠或換票號宣稱問題解決。各票局部修復與整體完成分帳。
- 完整 `npm test` 內的 `podcast/tools/card-renderers-linux.test.mjs`、`podcast/tools/gen-sector-card-editorial.test.mjs` 會直接建立／寫入 repo 的 `podcast/ep*`；後者也在 `podcast/ep49/本週族群榜/.editorial-test-*` 暫存。
  禁寫集目錄的任務須先以 OS 唯讀邊界保護 repo 再跑測試，暫存區另設於可寫目錄。
  拒寫負件（`EACCES`／`EROFS`）與既有缺件（`ENOENT`）分開記錄，不以拒寫或缺件當作測試通過。
- 唯讀測試的 `TMPDIR` 要用 Git tree 外的短路徑；放在 repo 裡會觸發 `IMAP_LOCAL_READER_REQUIRES_ISOLATED_ROOT`，路徑太長則會讓 Unix socket 測試失敗。開發機 jcv-code-dev 的 `/tmp` 本身也是 Git repo（有 `/tmp/.git`），不能用；可用像 `~/.cache/<短名>` 這種上層沒有 `.git`、路徑又短的目錄。（來源：JP-28、JP-35）
- `npm run test:ci` 未包含 `podcast/tools/owner-ruled-card.test.mjs`；改到 IG 歸屬（`instagram-publication` 等）時，要另跑 `node --test podcast/tools/owner-ruled-card.test.mjs`。（來源：JP-29）
- 本人已要求自行到 IG 核對舊圖卡發布版本時，由主控沿既有瀏覽器／公開貼文及發布原件查證。HTTP 限流、空登錄或本機圖版不同，不得轉成再問本人「是否發過／是不是這版」、請重貼網址或重做同一確認；保留讀取受阻的實際證據，繼續查可用原件，未核實就維持未知。本人責備重問不算公開版本確認。
- 本人明確說「我就有發」時，發布事實依本人確認接續本集回顧與圖卡；記真實確認時間及所指母體，不再以缺IG網址、平台圖檔SHA或程式cutoff重問本人。平台獨立查驗與事前已知性另列，不倒填發布／確認時間，也不以此代證native／正式工程門。
- 本人反覆要求清理施工副本（2026-10-26續令）：讀碼／覆核優先讀既有Git物件與具名檔案，不為每個審查複製歷史集數或完整工作樹。已結束副本由主控核原件、現用依賴與程序後主動退休，保留未提交差異及可驗還原資料；清理須回報實際容量，不只新增備份。細節沿 [容量退休流程](docs/runbooks/podcast-storage-retirement.md)，Claude入口同依本條。
- 本人2026-10-26續令：Herdr可多單施工；Herdr review（codex）＋讀者內容定稿留 Claude、持續討論並自行裁定下一步，Claude沿唯一既有對話且節省token。CI在已核資源內平行，GitHub交付與開發容量同步驗收；以24小時內完成、2026-10-28（三）Claude桌面版能真實製作為目標。僅新增關鍵本人依賴或改變明示硬限制才詢問；原話、三方回覆與本輪進度見[桌面交付續作](podcast/review/system-completion-2026-10-26/desktop-ready/work-plan.md)，原票額度與負件不重置。

程式施工、審查與合併自 2026-11-27 起改依 `/Volumes/JCV-Projects/tools/PI-WORKFLOW.md`。

## 派工流程（2026-11-27 起優先）

下方 Herdr 區塊與 `/Volumes/JCV-Projects/tools/PI-WORKFLOW.md` 牴觸時，以 PI-WORKFLOW.md 為準：

- 派工入口：助理用 Pi＋Claude 派工，執行者用 Pi＋Codex 施工、測試並開 PR。
- 審查分級與跨模型簽字：程式 PR 改由 `codex exec -s read-only` 唯讀審查，最後一行回報 `VERDICT`；不沿用舊分級與跨模型簽字流程。
- 交件：執行者最後一行回報 `DONE <PR 網址>`，不用 `herdr-task ready`。
- 不自行合併：執行者不合併。審查 0 blocker、0 major 時，由助理執行 `gh pr update-branch <N>` 更新至 PR 的目標分支，等 CI 全綠後執行 `gh pr merge <N> --squash --match-head-commit <sha>`，鎖定通過 CI 的 head SHA；不用 main-safety 或 `npm run pr:merge`。

需要使用者或 MacBook 處理的事（含正式機操作），寫成檔案放進 `/Volumes/JCV-Projects/tools/prod-requests/`，不用 `hc send`。
PI-WORKFLOW 第 4、5 點原訂以 `hc send` 交接的權限受阻代合與正式機操作，本 repo 一律改寫檔到 `/Volumes/JCV-Projects/tools/prod-requests/`。

<!-- jcv-work-order:begin v1 -->
## 共用 Herdr 任務規則

規則版本：JCV-HERDR-20261127-v4。載入驗證碼：HERDR-20261127。
本段由 P2 `workflow/AGENTS.shared.md` 產生，勿在各 repo 手改。

- 各 repo 由 `asst-<repo>`（Pi 套 Claude）派工，執行者用 Pi 套 Codex 施工，Codex 只讀審查。同一來源不重複派工。
- 沿用既有 issue／施工清單與授權範圍。任務附目標、必要背景、程式位置、驗收、依賴及短續做紀錄；只存結論與證據位置，不複製聊天歷史、不另行重企畫產品。
- 一個執行者同時一張任務，在該票獨立分支／worktree 施工；不得回退他人修改或擴大寫入範圍。跨 repo 配合交由對方的 `asst-<repo>` 另行派工。
- 審查依 `~/.config/jcv-workflow/installation.json` 的 sourceRoot 下 `workflow/review-policy.md`（JCV-REVIEW-20261127-v2）分級：有效 L1/L2 在原必要同 head checks／證據完整時免逐票 AI review；L3 保留一次合格獨立 review。未知或影響不明從嚴，施工者不得自行降級；原指定 Claude／跨模型／領域門保留，同模型獨立 review 不算跨模型簽字。
- 執行者交付需 commit、PR、實跑測試、proof 及短續做紀錄，最後一行回報 `DONE <PR 網址>`，不自行合併。有效 L1/L2 免逐票 Codex 審查；L3 由 Codex 只讀審查，須達 0 blocker、0 major。第 2 輪仍有 blocker 就交本人；若只剩 major（無 blocker），自動進第 3 輪，第 3 輪仍有 blocker 或 major 才交本人。CI 與必要審查只對同一 head SHA 有效；head 變更須重跑完整 CI 並重做必要審查。免審不免 CI／native／原負件或其他原驗收門。
- 本人授權助理在同一 head SHA 的 CI 全綠、通過原驗收門且符合上一條的分級審查要求後自動合併。先跑 `gh pr update-branch <N>`；若更新失敗（如衝突、權限不足），停止、不合併。合併前須立刻重新 fetch，確認最新 base 分支（多數 repo 是 `origin/main`） 是該 PR head 的祖先，並確認同一 head 的 CI 全綠。若該 repo 的 CI 已有 up-to-date 檢查，同一 head 的這項檢查也必須為綠。不得跳過任何已有但缺少結果或未通過的檢查。上述條件都通過才跑 `gh pr merge <N> --squash --match-head-commit <sha>`；否則先 `gh pr update-branch <N>` 再重新驗證。已知限制：伺服器端沒有分支保護，從確認到合併之間仍有短暫空窗，base 分支可能前進。不得自行部署、force push、關閉原驗收門或擴大 scope。缺依賴一次列明，沿用已授權範圍，不反覆要求同一批准。
<!-- jcv-work-order:end -->
