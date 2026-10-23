# C08 原生 Cloud 候選獨立審核

**REJECT**：候選引入一個可重現的 legacy 唯讀回歸。EP65 的凍結包不變、live registry 合法前進至 EP66 後，base 可讀舊包，候選回 `EPISODE_CONTRACT_WRONG_ROOT`。此外確認 dangling guard marker 的既有漏擋，base 與候選都存在。**目前 EP66 disabled；safe fail-closed stage 不等於新集功能交付。**

來源是真 Cloud task `task_e_6adae8e8efbc83239091e207b47af52a` 的 READY diff，5 檔、29475 bytes、SHA `249a8b2a74baf6b52068ce50bb4c8b834a0f16e45c028753e4f5a755688f7127`。base 為 `f45927330d1322c8ed2171130e67f6b97c6d4584`。root 套用後的 3 個 code 檔 SHA 與作者報告相符，`git apply --reverse --check` 亦通過。本 reviewer 未改 source、stage、commit、正式 registry 或外部 checkout。

完整 CLI command／stdout／stderr／exit、來源 SHA 與 tree 前後結果在 [JSON 回執](C08-independent-review.json)。只有以下兩組 fixture，沒有擴充第三組或修正程式。

## F1：live registry 前進後查 legacy 包

真路徑是兩版未改的 `ep65-flow.mjs init/status` CLI → 真 `verifyPackage` → 真 `ep65-package-proof.py` parser。沿既有 `ep65-flow.test.mjs` 的 `ep65-package-proof.test.py.build_run` 產生一份共用凍結包，base／candidate 使用逐 byte 相同的 package。包與所有 transport receipts 明標 `SYNTHETIC_TEST_ONLY_NOT_LIVE`；這是 parser／flow 元件證據，**不是 EP66 native export 成功，也不是遠端簽章證明**。

| 同一包、兩版相同操作 | base | candidate |
|---|---|---|
| initial init／status | exit 0，可讀 | exit 0，可讀 |
| 只新增一般 `ep65/cowork/recording-completed.json`，不改 registry | status exit 0 | status exit 0 |
| live registry 將 EP65 改 published、active 改 EP66 並加合法 Friday entry；凍結包仍不變 | status exit 0、ok:true | **status exit 2，status:422，`EPISODE_CONTRACT_WRONG_ROOT`** |

所有 status 前後均核整個 fixture tree，兩版皆沒有修改檔案。凍結 registry SHA 為 `240ac564f0baaf10c1cfaef93436e78cf0cf0b172854d8c1592c675fea9c6f8c`，合法前進的 live registry SHA 為 `6f88c253a69924d1e3d9f97dc8198677f64543645212f88113592b501c92b3c6`；base／candidate 完全相同。

定位：`lib/comparison-episode-contract.mjs:22` 在判斷 legacy／mutation 前，就把 current live registry 的全檔 SHA／bytes 與凍結 manifest row 比對；`ep65-flow.mjs:146` 每次 `load()` 都呼叫它。因此後段允許 legacy inactive readonly 的分支到不了。作者 `C08-result.md:10,15` 的 legacy 可查宣告不成立。只拿重新封裝過 registry pin 的 pure helper fixture，無法覆蓋真舊包跟 current registry 分離的情境。

最低要求：凍結 package identity 由包內已驗原件及 proof pins 判定；live registry 用於現在的 mutation 資格。合法 status／active 變動不可讓已驗舊包連唯讀都失效；root 身分仍須沿可信 config／原件 proof 驗證，不可刪掉驗證或信任 body 自述。

## F2：dangling 錄完 guard marker

在另一組 isolated fixture，用真正既有三原件 candidate shape 與 exported `candidateSubject()` 產生 B 的 intake，再建立 dangling `ep65/cowork/recording-completed.json` symlink。只在 `/tmp` 執行兩版真 `ep65-flow.mjs register` CLI，沒有正式註冊或外部寫入。

兩版結果相同：`lstat` 看得到 symlink，但 following-target `existsSync` 是 false；register **exit 0、接受 B、history B 長度變 1，新增／改變 15 個 fixture 檔案**。後續 status 也 exit 0。這不是「只安全拒絕，仍無 mutation」：該 fixture 的 candidate/state 寫入確實發生。

定位：候選 `ep65-flow.mjs:95–96` 的 marker 收集仍用 `existsSync`。**這是 base 已有缺口，不歸因成本 diff 新增回歸**；但新 contract 尚未把 marker-only 保護完整接到 filesystem 目錄項存在。修正應以不追目標的 `lstat` 檢查三種 guard marker，symlink／dangling／非預期型態與讀取錯誤須阻擋 mutation，並保留原件。合法 readonly status 應繼續可查。

## 作者 suite 與本輪範圍

作者報告列 broader suite `45 tests / 41 pass / 3 fail / 1 skipped`，並稱其中 legacy unit case 已修、另兩個 renderer case 為 `EXISTING_SECTOR_PRODUCER_REJECTED`（`D3 actual adapter...`、`R7 author render context...`）。本 diff 未改 renderer 程式或其斷言；本輪沒有重跑該 suite／renderer，也沒有驗證它們在 base 的相同環境必然失敗，因此不把「既有／fixture 環境」的因果歸屬當成獨立結論。這些觀測不可改寫成全 suite 綠燈，也不影響 F1 已有 base 對照的真回歸證據。

graph generation 為 2026-10-07；flow／proof 為 not_tracked，新 helper 為 missing，symbol 搜尋無結果。本輪以 current source、Git base、已驗凍結 fixture 及真 CLI 補證，沒有用空圖譜作不存在結論。受審 source 前後 bytes 全相同。

## 封閉下一票：C08-R1／DT2，native v2 proof 與 episode identity 全路徑

**Owner／依賴**：一位 P3 整合 worker 擁有下列檔案，root 收同一份最終 diff；其他 worker 的修改保留。既有 authenticated export/readback 的 owner 提供受授權原件與 transport witness；外部 P2 若仍有 EP65 固定路由，交明確 router owner dependency，不在 P3 偷改外部 checkout。先 fresh shared-context，來源／權限不明就留具體 RED receipt，不猜 endpoint、搬憑證或改正式 registry 造情境。

**Owned scope**：`comparison-episode-contract.mjs`、`ep65-flow.mjs`、`ep65-flow-adapter.mjs`、`ep65-package-proof.py`、`ep65-app-intake.py`、`ep65-app-receive.mjs`、`ep65-candidate-consumer.mjs`、`ep65-candidate-review.mjs`、`ep65-selection-delivery.mjs`，必要的 `ep65-writer-lock.mjs` episode state 路徑；既有 export template 的明確 v2 分支／小型 v2 template，以及這些直接 tests／原 Skill 契約 reference。禁止全 repo ep65 字串替換，禁止新調度器、第二套 intake、schema 假相容或 skip／偽造 PASS；deadline/news/calendar/voice/cost 與正式資料不在票內。

**同一交付的必要內容**：

1. 先修 F1／F2：legacy immutable proof 與 live mutation eligibility 分清；current registry 合法前進、錄完後仍可 readonly，任何 mutation 仍受 current status／active 與所有 marker 的不追目標存在檢查。
2. 既有真 exporter 明確產 `podcast-comparison-frozen-export/v2`，proof helper 按版本驗 native source identity、root、episode/date/slot、動態 episode core paths、原 bytes/SHA、exporter/template pins、index/chunk/final readback。legacy v1 繼續原驗證。generic manifest、假的 helperSha、producer 自述、改父欄位或跳過 final recheck 全不能取代 native witness。
3. 由 proof 確認的 episode contract 向下傳到 flow config、真 author-A source、app B submission／三原件、candidate manifest／subject、review context、gate receipts、selection nonce／consume、adoption plan 與 Notion 既有 writer。每一層都對同一 identity；body／actor 不決定 target episode。驗證 episode/date/slot/root／package 與 parent/context source，保留原兩臂完整當版 gate、本人選稿／兩鍵 nonce 及 r0→r1 上限。
4. state／ledger 以可信 root＋episode 隔離；budget 不能以換 package SHA 重新開 r0。換包要令舊 gate/nonce/context 失效，保留既有 revision／使用額度歷史，跨集 parent、subject、nonce、revision 與採用引用全部拒絕。

**驗證矩陣**：F1 兩版控制組與 current-registry-advance readonly；三種 marker 的 regular／dangling symlink／directory 均阻 mutation且不刪標記；Wed／Friday 各一集真版本 exporter→proof→flow／intake→candidate→review→雙臂 gate→nonce→adoption identity 連通；跨集、錯 root/date/slot、unknown schema、壞 chunk/final/pin、假 author／app／proof、換包 reset、nonce replay、過量 revision 均拒絕。至少一條必要研究缺件的真 gate 保持 BLOCKED，不能為測通採用降低 gate。

**Done／停止點**：同一最終樹的直接 suites、真 producer→consumer identity receipts、兩集對照與每個 native export 的原始 transport／readback／source hashes；fixture 與 native 證據各自標明，原件缺哪層就明列哪層。受授權來源若無法提供 Wed／Friday 所需 native 原件，不得改正式 active/status 造 positive；交精確 RED dependency，對未證 slot 維持 disabled。一次有界交付與一次獨立審核，不自行開第二輪或擴成新平台；不能以 safe refusal 結案成「EP66 已可用」。

本輪權責依最新 R045：三工具歸 Code，詞庫與 prewrite 由 Claude Code 錄後窄 diff／root 核對。這次只審 C08，先前五檔未改 bytes 的證據仍有效。
