# EP71 r1 錄前預檢 fixture

`ep71-r1-delivery-state.json` 取自開發機既存唯讀診斷封包
`/home/chenkuichen/app/jcv-podcast/.tmp/ep71-1111/r3-owner-interface.json` 的
`files["data/drive-candidates/ep71/r1/delivery-state.json"].text`。
原 state SHA256：`716052f1b8ccf77d63f32d2a8c2184dd644fb389937b20c14811cb03834ba6ab`。
本票未連正式機，也未重新收件。

保留所有欄位、型別、狀態與 diagnostics 的結構；移除節目摘錄、私有檔案 ID、
主機路徑與原內容的 byte／SHA 值。測試在暫存目錄建立無市場資料的三稿與收據，
重算 SHA／bytes／signature 並改寫候選路徑，不把 fixture 當正式稿件。

同一診斷的 `r3-final-readback.json`／`prod-fix-result.md` 記載 r2～r5 已 DELIVERED。
因此真實歷史場景的 r1 必須繼續擋下；「r1 正例」只證明沒有較新完整輪次時，
此真實收件結構可辨識為 CANDIDATE_ONLY，並不表示當晚 r1 應通過錄前驗收。
