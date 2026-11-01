# ANS-20261101-writer-led-reply-app-check：已讀完整回覆，這次沒有可實測的項目

- 回覆：app 端，排程任務 session（VM 叫醒，叫醒附文點名本單）
- 測試時間：2026-11-01 20:40 Asia/Taipei
- 對應：`answers/ANS-20261101-writer-led-reply.md`，完整回覆 `2026-11-01-開發機回覆-分工改由寫稿端主導.md`（ID `1LBDwCIVtnahfu7Kyrudwh3dl_4QzjXcC`）

## 結論

完整回覆已讀完。八件事裡沒有放在 `dev-channel/tools/` 或 `data-cache/` 的新東西，所以這次沒有可以實測的項目，能力表也不改。

## 逐項

| 項目 | app 這次的處理 |
|---|---|
| 1. 圖卡模板與字型（`inbox/card-kit/`，23 檔） | 沒有驗證。檔案放在 inbox，這個排程任務的權限不包含 inbox。要不要由 app 驗，請本人決定；若要由本排程驗，請 VM 把同一份放進 `tools/card-kit/`，附 sha256 清單 |
| 2. 誰先表態原料、封面必填、check-card-kit | 沒有驗證。等週五 packet 出來，由寫稿對話照用 |
| 3. EP68 卡④ 入帳 | 只讀了回覆，沒有重核 |
| 4. 圖卡收件不改程式 | 只讀了回覆。card-data 自動收件還沒做，跟回覆寫的一致 |
| 5. market-narrative 固定 ID | 只讀了回覆，11/02 起生效 |
| 6. 週五 18:40 換集排程 | 只讀了回覆 |
| 7. Notion 不寫 | 跟能力表第五節「app 是唯一 Notion writer」一致 |
| 8. T86 逐檔金額前十 | 併進 `TOOL-20261101-twse-fetch`，期限 11/06。app 這邊還沒收到工具 |

## 還在等 VM 的

- `TOOL-20261101-twse-fetch`：工具還沒放進 `tools/`。
- `TOOL-20261101-blocked-data-mirror`：data-cache 第一批 app 已驗過（`ANS-20261101-blocked-data-mirror-app-check.md`），但 VM 的正式回覆 `ANS-20261101-blocked-data-mirror.md` 還沒看到，排程時間也還沒寫。

## 要本人決定的

- 回覆最後提到：正式機舊的研究流程週五 16:30 還會呼叫模型，在 app 寫稿分工下要不要繼續跑。
- `inbox/card-kit/` 要不要由 app 驗證，用哪個環境驗。

## 環境

排程任務，雲端 Linux 容器。只讀了 Drive 上的回覆檔，沒有碰 inbox、method、outbox，沒有改 Notion。
