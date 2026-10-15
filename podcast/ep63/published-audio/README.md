# EP63 已上架音檔與實錄辨識來源

- Firstory RSS item：`cmv89lr8e01ae01x6giem7eem`，標題 `EP.63｜外資連六賣台積電、投信狂掃台塑傳產？加權震盪下，台積電法說與 11 月財報必看的 3 條生命線。`，發布時間 `2026-10-14 15:31:58 GMT`（台北 2026-10-14(Wed) 23:31）。
- 公開 RSS：<https://open.firstory.me/rss/user/cmmlxzdca1gpj01y9fau407u4>；enclosure 指向 `file.cdn.firstory.me` 原檔，2026-10-15 直接下載原檔（不經追蹤轉址，避免計入收聽）。本 item 的 enclosure length 為 0，改以實際 bytes 與 SHA-256 存證。
- 音檔 `ep63-firstory.mp3`：26,669,865 bytes，1,666.824 秒，SHA-256 `c75f3bfcdac8e1498b48db7845eb8bd977e5e3524bfbafa6413f5ef59164dfa9`。
- 開發 VM 沒有 EP63 錄音母帶，實錄來源是正式上架音檔；開頭即主持人開場，無插播廣告。
- `asr-large-v3/` 是開發 VM 用 large-v3（faster-whisper，CPU int8）對上述已播音檔的離線機器辨識；**未逐字人工校對，不能直接當作公開逐字稿同步**。2026-10-15 00:28–02:44 執行，機器高負載下約 2 小時 16 分。
