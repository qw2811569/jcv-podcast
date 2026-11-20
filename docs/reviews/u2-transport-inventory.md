# U2（JP-63）正式機 Drive 投遞入口盤點

正式機 jcv-dev 現在沒有任何一條「不加密鑰、不花錢、不用模型」又已實證能寫 Drive 的路，所以本票依 brief 停在第 1 步，只交這份盤點，沒有寫投遞程式。本人要做的只有一件事：選週二對帳單改走哪條路（建議比照逐字稿走 Notion，見最後一節）；選定前，11/24（二）的對帳單仍到不了寫稿端的 Drive inbox。

## 查核版本與界線

- 開工 HEAD／base：`c9c9e52b8c5b432893626dfb8ae5468925e9baa7`（`origin/release/p3-drive-flow-v3` 同 SHA）。physical cwd 是本票 worktree，host 是 jcv-code-dev。
- 共用頁 `shared-context.py check`：本輪 `PASS`，revision 139，state SHA `bf7e7fffc494317493b09fc732270e21fac74889465cb899cdafd282db0daaba`。
- codebase-memory：P3 tools 索引 `jcv-podcast-tools-release-v3` 停在 2026-10-30，指向別的工作樹；本票查的五個檔（`lib/feed-status.py`、`lib/transcript-drive-adapter.py`、`lib/drive-native-adapter.py`、`prepare-tuesday-scorecard.mjs`、`drive-cycle.py`）coverage 全是 `freshness: missing`。所以結論全部回到本 SHA 的原始碼、既有報告與 `git log`，沒有拿索引空結果當「不存在」。
- 本票沒有連正式機、沒有寫 Drive／Notion、沒有讀或新增任何憑證，也沒有改產品程式、manifest、unit／timer、state 或 lock。

## 盤點結果

「能在正式機跑」指程式本身沒有擋正式機，且正式機已有它需要的身分與權限；「實證」只算真寫入後讀回 bytes 相符的收據。

| 入口 | 跑在哪台 | 需要的認證 | 真實成功收據 | 能不能用在 U2 |
| --- | --- | --- | --- | --- |
| JP-44／#139 逐字稿 `TranscriptDrive.put()`（`podcast/tools/lib/transcript-drive-adapter.py:46–100`）：Python 起 `codex app-server`，直接 RPC 呼叫 `google_drive.upload_file`／`update_file`，`file_uri` 傳本機絕對路徑字串（`:76`） | 設計給正式機 | 正式機既有 Codex／Drive connector 登入（代表某個人帳號） | **沒有。** 11/17 正式機真測唯一一次 upload 回工具錯誤，結果 `REQUESTED_UNCONFIRMED`，update 與讀回都沒做（`deploy/transcript-feed-20261114/JP-42-RESULT.md:51,95–109`）。JP-44 查明直接 RPC 不會把本機檔轉成 connector 要的檔案物件，同類負件原文 `INVALID_ARGUMENT: file_uri [type]: Expected type ['object'], got str` 來自開發機 11/11 的 `docs/reviews/vm-wakeup-20261111/native-result.json`（不是正式機 11/17 那次；那次的完整錯誤正文沒保存）。PR #146 標題寫「改走已驗證的上傳路」，實際只加了調查文件，沒改程式 | 不能。已證明在正式機失敗 |
| `lib/drive-native-adapter.py` 的 `NativeDrive`＋`lib/drive-session/readonly-apps-client.py` | 正式機與開發機都在用（正式 drive-receive 收件） | 同上 connector 登入 | 讀取有：list／metadata／fetch | 不能。工具白名單只有 `list_folder`、`get_file_metadata`、`fetch`、`search`（`drive-native-adapter.py:9–10`），**是唯讀**，沒有寫入能力 |
| 開發機 drive-feed 上傳（`podcast/tools/drive-cycle.py` 的 upload／attempt） | 只限開發機：metadata 必須是 `jcv-code-dev`／`serious-courage-498515-g0`（`:1290`），透過 P1 `scripts/launch-codex.sh` 啟 Codex agent（`:1411`），每次上傳都開一個模型回合 | 開發機 Codex 登入＋模型回合 | **有。** 11/13 週五 70 檔逐檔讀回 SHA 相符（JP-44 重核） | 不能。程式只准在開發機跑（本人 11/20：排程只留正式機），而且靠模型回合上傳，正式機不准用 AI（JP-44 時 Assistant 依此裁示不採模型上傳） |
| `podcast/tools/dev-channel-poller.py` 回覆上傳（`put()`，`:110–130`） | 只限開發機（`:661` 核 jcv-code-dev） | 開發機 connector；實際寫入靠 launcher 開模型（`:26,342–345`） | 有開發機 ACK／ANS 收據 | 不能。同上：開發機＋模型。程式內直接 RPC 那段同樣傳路徑字串，`:345` 自己註明「該舊入口沒有 file-reference 轉換」 |
| `podcast/tools/blocked-data-mirror.py` | 開發機（檔頭 `Development-only raw mirror…; existing feed launcher uploads`） | 交給 drive-feed launcher 上傳 | 走 drive-feed 那條 | 不能。自己不上傳，靠開發機模型那條 |
| `podcast/tools/backup-raw.mjs`（rclone） | 本人 Mac（找 `/opt/homebrew/bin/rclone`，`:42`） | rclone remote 的 Google OAuth | Mac 備份用，非 inbox | 不能。正式機有沒有 rclone 與 OAuth 設定未查，就算有也是一把新的 Drive 憑證，不在本票授權 |
| 正式機服務帳號直接打 Drive API | 正式機 | VM 附掛服務帳號 `226661152097-compute@…` | **沒有。** JP-51 實測 scope 只有 `cloud-platform`，Drive 讀取直接 403 `ACCESS_TOKEN_SCOPE_INSUFFICIENT`（`docs/reviews/jp51-prod-sa-drive-probe.md`） | 不能。要停機改 scope，而且服務帳號沒有儲存空間、不能在個人 My Drive 建新檔，目標得換成共用雲端硬碟（JP-56 準備頁）。**本人 11/19 20:0x 已取消這條路**：「不建共用雲端硬碟，走 Notion……搬到 Drive 由寫稿端負責」，當晚停機取消；Drive API 已啟用並保留（`/home/chenkuichen/app/PLAN.md:468–469`） |
| 正式機 Notion 寫入（JP-58，逐字稿寫到各集 Notion 頁最底下） | 正式機 | 正式機 `~/.codex/config.toml` 的 Notion MCP 設定（`OPENAPI_MCP_HEADERS`，只確認存在） | 部署封包已做（JP-59），正式機真寫入收據本票未見 | 不是 Drive，不符本票「送進 Drive inbox」。可當替代路線，但要本人裁示（見最後一節） |

另外核過：`podcast/tools/prepare-tuesday-scorecard.mjs`（U1）沒有任何投遞程式碼；repo 內其他提到 `upload_file` 的都是測試、fixture、brief 或上面幾條的文件。

## 結論：為什麼停在這裡

brief 的三個條件——能在正式機跑、不新增密鑰、不花錢——沒有一條同時滿足：

- 能在正式機跑的寫入路（逐字稿 put、服務帳號）都已有正式機的**真失敗**原件，不是沒試過。
- 有真成功收據的路（drive-feed、dev-channel）都綁開發機而且每次開模型。
- 剩下的辦法都要新東西：新 OAuth 憑證、停機改 scope 加共用雲端硬碟，或等 Codex 出公開的檔案轉換入口。其中共用雲端硬碟本人 11/19 已取消（改走 Notion）；OAuth 本人沒有否決過（JP-44 列為候選），但它是新增長期密鑰，本票無權新增，所以也不能由本票直接做。

依 brief「沒有任何一條合法可用就停在這裡」，本票不寫 `feed-delivery.py`／`deliver-tuesday-scorecard.py`，也不寫 fake transport 測試——在沒有真入口時寫投遞程式，只會產出一個 fake 綠、正式機永遠跑不動的東西。

## 缺什麼、誰能補

| 缺的東西 | 誰能補 | 補了之後 |
| --- | --- | --- |
| 選定週二對帳單的投遞目的地與路線 | 本人（一個選擇） | 依下節開窄票 |
| 若選 Drive 直傳：共用雲端硬碟＋服務帳號成員＋停機改 scope `cloud-platform,drive`（JP-56 第一、二段） | 本人建共用雲端硬碟（約 10 分鐘）；若加不進服務帳號，要 Workspace 管理員打開「允許組織外身分存取共用雲端硬碟」（JP-56 第一段第 3 步）；OPS 停機改 scope | 還要新寫一支用服務帳號 token 直接打 Drive API 的上傳程式（現有 connector 路線不能用）；inbox 改成共用雲端硬碟裡的資料夾，寫稿端要改讀新資料夾 |
| 若選 OAuth：本人帳號的 Drive OAuth 憑證（JP-44 列的候選名：`JP44_DRIVE_OAUTH_CLIENT_ID`、`JP44_DRIVE_OAUTH_CLIENT_SECRET`、`JP44_DRIVE_OAUTH_REFRESH_TOKEN`，尚未提供） | 本人或帳號 owner 授權一次 | 可寫原 inbox；但這是新增長期密鑰，本票不准 |
| 若選 Notion：正式機那把 Notion 憑證對目標頁的寫入權限當次證明；週二對帳單寫到哪一頁 | 本人裁示頁面；部署 owner 驗權限 | 沿 JP-58 的寫法與讀回收據 |

## 給本人的選項（只需選一個）

1. **比照逐字稿走 Notion（建議）**：正式機把九檔 JSON／CSV 內容寫進當集週三節目的 Notion 頁最底下（或附件），寫稿端自己搬到 Drive。理由：正式機已有 Notion 設定、JP-58 已有同型寫法和讀回收據格式可抄（但正式機那把 Notion 憑證的寫入權限還沒當次驗過，要另證一次）、不用停機也不用新密鑰，和本人 11/19「搬到 Drive 由寫稿端負責」同一個方向。要本人點頭的是：這是「Notion 只由 Claude app 寫」之外的第二個程式寫入例外（第一個是逐字稿頁尾）。
2. **改回共用雲端硬碟直傳**：重啟 11/19 取消的 JP-56 路線，本人要建共用雲端硬碟，正式機要停機 5–8 分鐘。好處是真的進 Drive；代價是要停機、可能要 Workspace 管理員改設定、要新寫服務帳號上傳程式、寫稿端換資料夾。
3. **本人帳號 OAuth 直接寫原 inbox**：本人或帳號 owner 授權一次，把三個憑證放進 herdr-secret（候選名見上表），正式機程式用它直接打 Drive API 寫原 inbox `1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ`。好處是不停機、寫稿端不用換資料夾；代價是多一把長期密鑰要保管與輪替，且要新寫上傳程式。
4. **先不做**：週二對帳單維持在正式機本地產出（U1 已能產），11/24 寫稿端拿不到，週三照舊從 brief 讀。

## 路線定了以後 U2 要怎麼做（已核的可共用件）

- 嘗試帳直接共用 JP-54 的 `podcast/tools/lib/feed-status.py`：`FeedStatus(root, date=, slot=, episode=).record(phase, result, error=, missing=, unknown_write=)`，寫 `inbox/feed-status.json`、schema `feed-status/v1`，有檔案鎖、只追加、原子寫入。phase 白名單是 `environment／collect／prepare／method_preflight／upload`，週二可用 `collect`／`upload`，不用另起 schema。但 `validate()` 的 slot 只收 `wed`／`fri`／`None`（`:52`），週二要嘛加一個 `tue`（同檔小改＋測試，要確認週三／週五讀這份帳的地方不會因新值擋下），要嘛用 `None` 加 `date` 區分；這要在實作票裡定，不能自己猜。另有 `run(phase, call)` 包一次 STARTED／結果兩筆（`:60–82`）可直接用。
- 若走 Drive：inbox 資料夾 ID 照 `podcast/tools/drive-cycle.py:43` 的 `INBOX_FOLDER` 讀（`1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ`），不寫死新 ID；但若改共用雲端硬碟，這個 ID 就會換，要本人給新 ID。
- 寫入行為照 brief 第 3 點：同週已成功不重送、寫後讀回比 sha256、失敗照實寫 `result=failed`＋錯誤原文、不碰週三／週五檔、九檔缺件照 U1 契約（`docs/reviews/jp53-tuesday-data-contract.md`）。
- 測試先紅後綠用 fake transport；但 fake 綠只證明程式邏輯，正式機真寫入另要一次 create→讀回的原件。

## U3 要接的東西（只列，不寫 timer、不部署）

- 正式機指令：先跑 U1 `node podcast/tools/prepare-tuesday-scorecard.mjs`（照 JP-53 契約的參數），再跑選定路線的投遞程式（尚未寫）。
- 認證名稱：選 Notion 用正式機既有 Notion MCP 設定；選共用雲端硬碟用 VM 服務帳號 metadata token（不需新密鑰，但要 scope `drive`）；選 OAuth 用上表三個候選名。
- 建議排程：週二收盤資料齊後、18:30 前，例如 17:30 跑一次、18:00 補跑一次；兩次都進 `feed-status.json`。

## 尚未證明

- 正式機現役 connector、Notion 憑證與寫入權限的當次狀態（本票沒連正式機）。
- drive-feed inbox `1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ` 的擁有者與是否在 My Drive（本票沒讀 Drive metadata）。
- 正式機上有沒有 rclone 或其他 Google 憑證（沒查，且就算有也屬新增範圍）。
- Codex app-server 之後版本是否新增公開的檔案轉換入口（JP-44 只核 0.167.2）。
- 任何路線的真寫入、讀回與 11/24 自然投遞。
