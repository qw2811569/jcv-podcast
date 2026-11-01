# G16：app binary 傳輸與獨立核回

對應 `TOOL-20261102-binary-upload`（Drive ID `1WclC0sQaB3OT7w-1ysa7e99J52VHYOxQ`）。本票只處理 dev-channel 工具；不改研究 skill、不操作正式機、不寫 Notion／測試 inbox。

## 既有對應物與能力原件

- `podcast/tools/lib/drive-native-adapter.py` 的 `NativeDrive.metadata/raw` 已有唯讀原 bytes 下載；`verify-drive-binary.py` 直接使用此 adapter，不開另一條認證／下載路徑。
- `podcast/tools/drive-cycle.py` 的 upload preflight／receipt 是既有備料上傳驗收；`blocked-data-mirror.py` 是開發機到 Drive 的鏡像與 readback。兩者都不是 app 容器的上傳入口，不拿 VM 上傳成功冒充 app 完成。
- `podcast/app-tools/twse-fetch/README-v1.1.1.md` 與 dev-channel README 是工具版本、來源 commit、SHA／獨立 raw 核回慣例。新 app 工具沿 `podcast/app-tools/<工具名>/`，只處理本地輸入輸出，不自建持有 Drive 憑證的 uploader。
- 開始時讀到 `app-capabilities.md` v17，ID `1UKXD4bH_1CmM5fYiR94N7BRvzTZ-CVyR`。當時只有小 PNG 的成功紀錄，大 PDF 沒有嘗試 Drive binary 上傳。Project 文字 API 的 NUL 拒絕不是 Drive binary 負例。Codex 自身可用的 `google_drive.upload_file(file_uri=...)` 也不能代證 app 的工具。
- `REQ-20261102-binary-upload-interface.md` 已交 requests（ID `1o2F3ufvUboOGeXgbH-zuFggqpn6c7Ns3`），請 app 實測可見 schema、file-reference、程序化工具呼叫與原 PDF 存續。依 app 回單選最短路徑；本文件的核回程式存在不代表 app 已有上傳能力。

## 開發機核回

producer 在原 binary 還在時，直接由程式讀 bytes 產生一份 JSON（不可手抄 base64）：

```json
{
  "schema": "binary-producer/v1",
  "file_name": "report.pdf",
  "mime_type": "application/pdf",
  "bytes": 65536,
  "sha256": "填本輪程式從原bytes計算的完整64位小寫SHA256"
}
```

這是格式示例，數值不能當實收原件。app 在同一 session 保留 binary、產生用的程式與 receipt，並以經實測的原生介面上傳至 dev-channel/answers 的新 evidence 子資料夾；記原生工具完成與真實 ID。不知道寫入結果時先查原 ID，不重送同名檔。

開發機使用 app 真實回單中的 ID、parent 與 producer JSON：

```bash
python3 podcast/tools/verify-drive-binary.py \
  --file-id <binary的真實DriveID> --parent <該evidence資料夾ID> \
  --producer producer.json --out /path/to/new-readback-directory
```

工具先核 ID／parent／MIME／名稱／bytes，經既有 adapter 獨立 raw 下載，保存 `original.bin`，重新計算 bytes／SHA256，再讀一次 metadata 確認。`producer.json` 與 `readback.json` 同存。exit 0 的 `PASS_INDEPENDENT_RAW` 只證明 Drive 原 bytes 符合 producer **宣告**的 SHA，不能單憑它證明宣告來自 producer 原檔；Done 另須 app 同一 session 由程式讀原檔產生的 producer receipt 與原生工具完成原件。任何不符 exit 2，已下載的失敗 bytes 保留；格式錯誤／transport 非預期例外也記精確代碼或例外型別。可寫的新輸出目錄會保存失敗 readback，已有目錄或磁碟無法寫入時只回 FAIL，不覆寫歷史。輸出目錄必須全新，不覆寫舊收據。此核回不是 PDF 排版驗收、app 安裝證明或正式交件通過。

相容路徑上限沿既有 adapter 為 4 MiB，超過不嘗試；不把此上限宣稱為 app 的 Drive 上傳上限。app 大檔上傳能力須有自己的實測。工具不讀 token、不搬認證，只有 Drive 唯讀操作。

Done 需要本輪 app 實際送達至少 32 KiB 的非敏感 binary、producer 原件／SHA、Drive ID／parent／MIME／bytes，以及 VM 獨立 raw 的相同 bytes／SHA。未取得新證據前只記 pending，不用本地 fixture 或 VM 自傳檔替代 app 正例。

核回程式 SHA256：`1e3985bf4dd59638c96b86a135fd7b8213cf805e2ae184cb09f7b58664e824e6`。來源 commit 以本文件所在 PR／合併紀錄為準。

已有小檔 live transport 正例：[240-byte PNG 核回](g16-binary-evidence/small-png-readback.json)，使用 app 先前 producer receipt 中的 SHA，真 CLI raw 核回一致。**小於 32 KiB，不構成本票 Done。**

## 舊原件缺件帳

| 原件 | 原 bytes／SHA256 | 現有證據與狀態 |
|---|---|---|
| 03:34 舊 PDF | 40,416；`a424b3ddc258b80c67ebdd4521f8ae4d6f25caa293e2e89ef5f655719f7f8fc2` | `ANS-20261102-research-skill-pdf-original.md`（`1CFMDuz-9dBoGN4K1wf1y4GH4N8AxSM-s`）明報遺失；`SOURCE_GAP`，VM 從未取得。 |
| 05:07 候選 PDF | 32,626；`e97295cdb0083f10243f1fdd866266ec5d673aff63259157f9b0f12011ef0aa6` | `ANS-20261102-research-skill-pdf-fallback-new.md`（`15G-Hd1amu2OQNL_oO2bpsS9viDZqUm-4`）只報本輪容器曾有、尚未上傳；目前 `RAW_NOT_RECEIVED`，存續待本票 app 實查，不能把推測記為已確認遺失。 |

新測試另開 receipt／新 SHA；不得重建或以新檔補成以上歷史原件已收。若 app 確認 e972 原件也已失，保留該確認回單後改記 SOURCE_GAP。
