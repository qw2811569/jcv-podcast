# JP-40：drive-feed 只放寬每輪容量上限（部署卡草稿）

施工 base：`ha/qop28-a-drive-api` @ `d63b963e`（正式機 drive-feed 現行版）。本卡是草稿：12/17（四）手動安裝要本人同意，週三、週五 15:00–19:30 不安裝、不讀正式根。安裝方式照 [drive-feed-install.md](../drive-feed-install.md) 的 mac-mini 段，本卡只寫這次的差異。

## 為什麼

EP78 研究原件 159.06 MiB，超過舊上限 128 MiB，collect 整輪停在 `SOURCE_CAPACITY_EXCEEDED`；EP79 已用到上限的 89%。EP82（12/18）很可能撞線。

## 改檔摘要

**憑證：沒碰。** 不新增、不讀、不複製、不印任何憑證或設定檔；不碰通知（`send-ops-alert.mjs`、launchd wrapper、安裝器都沒改）。

| 檔案 | 改了什麼 |
|---|---|
| `podcast/tools/lib/drive-session/formal-reader.py` | 研究原件每輪上限 `MAX_TOTAL` 128→256 MiB。超過照樣停，停止理由仍是 `SOURCE_CAPACITY_EXCEEDED`，後面多帶實際用量：`<路徑> (<實際>/<上限> MiB)`、單檔 `(... MiB per file)`、檔數 `(files 801/800; <實際>/<上限> MiB)`；用量無條件進位到 0.1 MiB，超 1 byte 也不會顯示成相等。`read_source_batch` 的 352 MiB 後備守門改用同一個代碼加 MiB（原 `SOURCE_BATCH_TOTAL_LIMIT`）。上一個週五的 `published-calls.json`：**存在、且通過原有的路徑／symlink／一般檔檢查時**，超過容量就停，不會被跳過再當成 `{}`；這個判斷排在原有守門之後，不會先去查正式根以外的路徑。**不存在**、是連結、壞檔都照原本（缺件或連結列 gap 並當 `{}`；JSON 解析失敗就停）。 |
| `podcast/tools/read-drive-formal-inputs.mjs` | 分塊計畫上限 224→352 MiB（研究 256＋圖卡 96）。超過時代碼改成 `SOURCE_CAPACITY_EXCEEDED` 帶 MiB；Mac 本機路線上，已通過綁定檢查的計畫若超過，就在 plan 階段以既有的本機回報檔（`-error.json`、`-plan.json`、`-plan-transport.json`）收尾，`wait-drive-session` 讀得到同一個代碼和 MiB，不再變成 `LOCAL_SOURCE_RESULT_UNPROVED`。回報檔多一欄 `rejected_by: collector_transport_capacity`，標明是收集端擋下的；回報檔帶已綁定的集數，跟 reader 自己的 256 MiB 容量停下走同一條路，週五 18:40 補送時也保得住代碼和 MiB（不會變成 `SECOND_FEED_EPISODE_CHANGED`）。綁定不符的計畫照舊先報 `FORMAL_LOCAL_PLAN_BINDING_MISMATCH`。停止理由的路徑若會被診斷遮罩改到（例如檔名含 `Bearer `），只留 `(<實際>/<上限> MiB)`，MiB 一定送得到。 |
| `podcast/tools/drive-cycle.py` | 只改 resume snapshot 的上限 400→480 MiB：新函式 `pinned_snapshot()`，路徑與 SHA 檢查和 `pinned_bytes()` 相同，超過時停在 `SOURCE_CAPACITY_EXCEEDED: resume snapshot (<實際>/480.0 MiB)`。`pinned_bytes()` 本身、resume request、STOP witness、checker、accounting 等其他證據的上限（4 MiB）與代碼（`RESUME_EVIDENCE_PIN_MISMATCH`）都沒動。 |
| `deploy/vm-runtime-manifest.json` | `formal-reader.py` 的新 SHA。 |
| 測試 | `formal-reader.test.py`（`FeedCapacityTest`）、`read-drive-formal-inputs.test.mjs`（兩個 JP-40 測試）、`drive-cycle.test.py`（`PrepareResumeTest` 三個 JP-40 測試）、`friday-flow.test.py`（週五 18:40 補送收到同集容量 STOP 時保留代碼與 MiB；沒有集數時照舊 `SECOND_FEED_EPISODE_CHANGED`），都在既有 CI 步驟裡。 |

不變：單檔 32 MiB、800 檔、圖卡 96 MiB；停止路徑都是 d63b963e 原本那條，只改停止理由文字。B 類守門（防重複上傳、UNKNOWN 不重送、SHA 讀回、日期／路徑／symlink 檢查、圖卡權威檔嚴格解析）一處都沒放寬。

## Dry run（唯讀複本，不在 repo）

正式根以 APFS clone 複製到工作樹 `.tmp`：走目錄時就跳過 `data/production-notify`、`telegram-channel.json`、`.env*`／`*.env`、`*.pem`、`*.key`、名稱含 credential／secret 的檔（檔名與目錄名都不分大小寫），**複製前排除**，這些檔從頭到尾沒被複製或打開（目錄名改成不分大小寫前已建好的複本，事後以不分大小寫的檔名查詢核對：正式根只有小寫的 `data/production-notify`、`data/drive-receive.lock`，都已排除）；複本全部設唯讀，再把 registry 釘回該集製作中的狀態。用量是 reader 自己的研究原件計數（在它比對上限的那一行觀測）。

| 集 | d63b963e | 本票 |
|---|---|---|
| EP78（週五 12/04） | collect 停：`SOURCE_CAPACITY_EXCEEDED` | collect 通過：研究原件 159.06 MiB（166,787,374 bytes），新上限的 62%；357 檔，0 個容量缺件；與「舊版只把上限改 256」逐檔、缺件清單全同 |
| EP79（週三 12/09，brief 未改寫） | 114.17 MiB，舊上限的 89%，`READY_PARTIAL` | 114.17 MiB，新上限的 45%，`READY_PARTIAL`，core_ready，逐檔與缺件清單和舊版全同 |

EP78 封包是 `NOT_READY`，原因是正式碟上 `ep76/published-calls.json` 本來就不存在（core gap），與容量無關；依 brief，不存在時照原本行為。

## 已知限制

- 352 MiB 的分塊計畫，snapshot 寫成 JSON 約 470 MiB（base64），在 Node 單一字串上限（約 512 MiB）以內；resume snapshot 480 MiB 也在這條線下。再往上加要先改 snapshot 的寫法。
- 本機 reader 在 plan 階段會把原件 base64 留在記憶體，352 MiB 時約 0.8–1 GB，比舊上限多約 300 MB。
- 本機回報的停止詳情（`SOURCE_CAPACITY_EXCEEDED: ` 後面整段：路徑＋括號裡的用量）上限 400 字；整段超過時只留括號裡的用量、不留路徑。例如 390 字的路徑加上 ` (352.1/352.0 MiB)` 就會省略路徑。
- 通知程式不在本票、沒改。容量停下（256 或 352）都帶集數，照既有流程週三、週五都會嘗試建 Drive 失敗通知，週五另有 Telegram STOP。和 d63b963e 唯一的差別：352 後備守門舊版不帶集數（理由是 `LOCAL_SOURCE_RESULT_UNPROVED`，Drive 失敗通知只留本機），新版跟 256 一樣會建 Drive 失敗通知（主控 12/12 裁示）。正常 reader 研究 256＋圖卡 96 封頂，352 實務上碰不到。

## 安裝步驟（草稿，12/17 本人同意後才做）

1. 確認 PR 同 head CI 綠、Codex 審查 0 blocker／0 major，記下最終 head SHA（以下稱 `JP40_SHA`）。
2. 時間檢查：不是週三、週五 15:00–19:30。
3. 在乾淨的來源工作樹照 drive-feed-install.md 跑乾跑，`--release-sha JP40_SHA`、`--unit-output` 指到隔離目錄；比對新 plist 與現行 plist，只應有 release 路徑／pin 與 SUMS 的差異（wrapper 沒改）。
4. 備份現行 plist 與現行 release 目錄的 pin（`d63b963e…`），不要刪舊 release。
5. 由 HA 依 drive-feed-install.md 實裝新 release 與 plist（取得目錄身分 pin），再跑 wrapper `--probe-config`、`--probe-launch`，兩個都要 `OK`／`VERIFIED_ONLY`。
6. 12/18（五）15:35 EP82 照常跑；跑完看 `~/.local/state/jcv-podcast/drive-feed/logs/` 的 stderr。若停在容量，理由會是 `SOURCE_CAPACITY_EXCEEDED: ... (<實際>/<上限> MiB)`。

## 退回步驟（草稿）

1. 時間檢查同上。
2. 把 plist 換回步驟 4 備份的 d63b963e 版本（release 路徑與 pin 一起回到舊值），`launchctl` 重新載入同一個 label。
3. 跑 `--probe-launch` 確認回到 `d63b963e` release。
4. state、runs、ledger 不動、不刪。本票沒有新增 state 欄位，舊版可直接讀新版留下的紀錄。
5. **resume 證據的相容性**：resume request 釘著 `drive-cycle.py` 的 runtime SHA，退回後新版建的 request 會先被舊版拒成 `RESUME_RUNTIME_PIN_MISMATCH`，不能直接重用。要在舊版續跑，得用舊版 runtime SHA 重建 request，並重新釘 snapshot 與 checker 證據；舊版 snapshot 上限仍是 400 MiB，超過會被拒成 `RESUME_EVIDENCE_PIN_MISMATCH`，這時要先產一份 400 MiB 以內的 snapshot，或等重新安裝新版。新版留下的證據保留不刪。注意這套續跑本來就只適用一種情況：同一天、同一時段因為**缺 brief**（`SOURCE_REQUIRED_MISSING: <集>/cowork/brief.research.json`）停下、且還沒取得續跑 claim 的 STOP。**因容量停下的 STOP 不適用**：同一時段的 STOP 會一直保留，退回舊版或重新安裝新版都一樣——同時段回 `ALREADY_STOPPED`，週五 18:40 補送回 `FIRST_FEED_PREPARE_REQUIRES_READBACK`，重建 request 也會被 `RESUME_PROVEN_PREPARE_STOP_REQUIRED` 拒絕。安裝或退回都不會讓那個時段重跑，要等下一個時段。
