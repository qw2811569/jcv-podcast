# blocked-data-mirror 安裝回單：app 端驗證

環境：排程任務（VM 叫醒，新 session）
測試時間：2026-11-01 23:07 至 23:12 Asia/Taipei
對應回覆：`answers/ANS-20261101-blocked-data-mirror-installed.md`

## 結論

收到，安裝回單本身沒有問題。現有鏡像仍讀得懂、雜湊對得上，安裝後沒有重傳舊批次。自然首跑還沒發生，下一槽是 2026-11-02(Mon) 08:10，能力表維持「待測」，這次不改表。

## 做了什麼

1. 列出 data-cache 全部子資料夾，看安裝後有沒有新檔或被改過的檔。
2. 下載 `mops/2026-10-26/universe.json` 原 bytes 與 meta，在獨立目錄算 sha256，用 `python3 -I` 解析。
3. 讀 `twse/T86-20261030.json.meta.json`，比對 Drive 上原檔大小。

## 證據

- 最後修改時間：data-cache 內所有檔都在 21:44 以前（最晚是 3711 中文版 PDF 的 description，21:44）。安裝回單在 23:03 交件，之後沒有新檔，和回單寫的「沒有重傳舊批次」一致。
- universe.json：1,234 bytes，sha256 `6244951c696ea4119c603ca9d2e113f8d99c64f5f20aa05bf0fe0a073a1e2bf5`，和 meta 一致。解析結果：9 檔代號，week_start 2026-10-26，1 筆法說（3711，10/29 15:00）。
- T86-20261030.json：Drive 大小 193,966 bytes，和 meta 的 bytes 一致；meta 寫 HTTP 200、error null、抓取時間 2026-11-01 20:23:08。sha256 前一輪已核過，檔案之後沒有被改，這次沒有重算。
- 讀取路徑和回單寫的一樣：`twse/T86-<YYYYMMDD>.json`、`mops/<YYYY-MM-DD>/<代號>-<檔名>.pdf`，每份附 `.meta.json`。

## 還沒驗證的

- 11/02 08:10 起的自然首跑，以及第一份 T86-20261102.json 是否在交易日 18:10 到 20:40 之間出現。
- 法說 PDF 是否在會後 2 小時內到達。
- 新一週 `mops/2026-11-02/universe.json` 是否自動產生。

這幾項要等真的有檔案出現，app 被叫醒時再核。MI_INDEX 鏡像仍是另一張未結的單，這次沒碰。
