# C08-U27-WEB-NORMAL-1-R1｜唯一同點修正（owner 結果）

狀態：**R1 候選，待原 Pi thread `1c9c0a84-2952-4d86-b36f-7f26fe2c2200` 同點複驗；不是 accepted、不是 native web 接通。**

- Base：`103bfee968ce398723728c4409a04098a7793ca2`（origin `claude/c08-web-normal-staging-6r1bfh`），branch `claude/c08-u27-web-normal-r1-mqyysy`。初始 checkout 是 integration HEAD `a5d11be`，未使用；先 reset 到 exact base、核 6 檔 pins 後才改。
- 只改兩個 owned 檔；readonly 四檔、base 內原票 14 個 evidence 原件逐 byte 不變（pins 見 `result.json`）。Pi review md/json/G2 只收 inline，未寫入 repo。
- Node：Cloud `v22.22.0`（Pi 原跑 v24.13.1）。

## B1–B4 修正

| 點 | 修正 | R1 正反測（全部帶有效同一 binding 才走到真 reservation／NOOP／readback／plan） |
|---|---|---|
| B1 | podcast root 內固定 `web-normal-authority-binding.json`＋authority root `authority.json` 互綁；lineage 只在 authority，outputRoot 只放 packet 副本。缺 binding 在任何寫入前 `WAITING_WEB_NORMAL_AUTHORITY_BINDING`；不符／overlap `AUTHORITY_BINDING_INVALID`；`authorityRoot`／`stagingRoot` 參數 `OVERRIDE_REFUSED`。plan 由 authority 讀共同 cap，列出的 root 若自帶舊式 lineage 即 `REJECTED_SECOND_COUNTER`。 | A 耗盡 r0＋r1 後 B root／新 ID／新內容／帶 parent 皆 `REJECTED_REVISION_CAP`；改研究版本不出 packet；B root 同 bytes NOOP；plan 列 [A,B]／[B]／[] 同一 cap；跨 root 兩真 process 只一個 reservation；無 binding 零寫入。 |
| B2 | 同 digest 先核 exact parent（r0=null、r1=r0 digest）再 NOOP／續接。 | r0 帶 parent、r1 帶 null／錯／舊 parent 均拒且 authority 樹不變；正確 parent 換 ID NOOP；r2 拒。 |
| B3 | `validateLineage` 一個唯讀驗證器用於 retry／r1 前置／readback／plan：subject exact bytes、reservation strict keys＋bytes＋raw3 自證＋parent 鏈、完成 revision raw／derived／receipt 全在、envelope 對 raw3、receipt bytes＝由 exact reservation bytes 與實際 derived hash 重組者。 | Pi 三原反例＋missing derived、merged drift、receipt parent／packet／subject／cap、完成後刪 receipt、改 envelope 並重算 receipt hash：retry、r1、readback、plan 全拒，authority 樹 bytes 不變；真 SIGKILL 後換 root 精確續接一次；截斷 reservation 保全並阻擋。 |
| B4 | Friday 在 SOURCE_READY 前唯讀跑原 `promoteFridayEvents(write:false)` 須 `idempotent`，writing brief 須 exact 綁 canonical bytes；checker／verifier／inspect 注入一律拒。 | 真 `selection-validation.mjs --write` CLI → 真 research brief／checker → 真 `run-cowork-handoff.mjs --phase writing --mode prepare` CLI（含 promote，`state=promoted`）→ 真 checker → packet／r0。負例：未 prepare、缺任一 staged、staged≠canonical（兩件各自合法）、直接 build brief 綁無效 pair（schema／date／roster／source_register，builder 本身照寫出）、canonical 換版未重跑 prepare；全部在 packet／reservation 前拒絕、零寫入。原 owner stub 正例改為負例。 |

## 實跑

- `node --test podcast/tools/lib/podcast-web-session.test.mjs`：22/22，exit 0（`direct-test.*`）。
- 原票 isolated driver 三檔：author 123/123、helpers 25/25，exit 0（`isolated-routing.*`）。
- 未跑：原 planned raw command（既有 workspace failure 不改判）、full CI、npm install。原 Pi G2 probe 未修改也未拿來判綠：它呼叫 R1 前的 per-root API 且無 binding，原樣只會停在 WAITING；同點反例已在 owned test 帶有效 binding 重做。

## 缺口（照實）

- authority binding 只有 LOCAL SYNTHETIC fixture；repo 真 podcast root 沒有 binding，所以實際使用仍是 `WAITING_WEB_NORMAL_AUTHORITY_BINDING`。owner 若在 podcast root 另行重新 provision binding，helper 無法察覺（helper 從不寫它）。
- 週五 fixture 為本地合成：policy 唯讀複製 repo 原件、選股歷史 ep40–56 合成；writing prepare 以 symlink 讓 executor 執行 repo 原 tool 原始碼；`script-vs-delivery.py` advisory 回 GAP（fixture 無逐字稿），依設計不阻擋。
- Cloud 無 controller shared-context，不宣稱 PASS。D1 `WAITING_PRIVATE_DRIVE_IDENTITY`、D2 `WAITING_WEB_SOURCE_READ`、D3 `WAITING_RAW3_TRANSPORT`、canonical `WAITING_CANONICAL_LINEAGE_BINDING` 不變；canonical consumer 未啟用。
