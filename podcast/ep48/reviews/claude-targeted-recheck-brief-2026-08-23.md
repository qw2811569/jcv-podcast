# EP48 已修項目窄幅複查（唯讀）

你是 Claude，只負責補盲與挑錯；Codex 是唯一整合者。全程唯讀，不得修改檔案、不得新增規範、不得替主持人簽核，也不要把範圍擴成全案重審。

請只確認上一輪被 BLOCK 的下列問題是否已修掉。每一條輸出 `PASS` 或 `BLOCK`，BLOCK 必須附 `file:line` 或 PNG 檔名與可重現理由；若無問題，不要另提風格偏好。

## A. 每週台股大小事

檢查：

- `docs/self-media/podcast/ep48/每週台股大小事/` 目前 5 張 PNG、HTML、`card-data.json`
- 封面是否只向觀眾說「三件大事＋除息校正」，不再出現製程說明。
- Jackson Hole 頁是否已提供足以判讀的內容，不再重複「時間表未公開」。
- ADI／Nvidia 句子是否已改成先後需求訊號，不再把供應鏈上下游關係說反。

## B. 上週事件回顧候選系列

檢查：

- `docs/self-media/podcast/ep48/上週大小事開獎/` 目前 5 張 PNG、HTML、`card-data.json`
- 封面是否只呈現觀眾價值，不再出現製程筆記。
- ADI 頁是否只用 ADI 自身股價，不再放無來源的台股同業反應。
- Fed 頁是否沒有同一結論重複兩次。
- 出口訂單頁的機械 `+31.3%` 是否在 research/feed 有可追溯來源，且 review evidence claim 綁定完整。
- 注意：`上週大小事開獎` 只是候選名稱，未經主持人裁定；名稱未定不是內容 BLOCK，也不得代替主持人決定。

## C. 下週族群表態

檢查：

- `docs/self-media/podcast/ep48/下週族群風向/` 目前 4 張 PNG、HTML、`card-data.json`
- 公開頁首是否一律顯示「下週族群表態」。內部路徑／檔名保留 `下週族群風向` 是既有資料契約，不能列為公開文案錯誤。
- 卡 2 是否清楚呈現 3／8，以及扣除 3 個平手後 3／5；不可只突出 60%。
- 卡 3 是否明說「本週法人雙買 4 檔」與「上週雙買訊號池退場 6 檔」是不同來源母體、可重疊。
- 卡 4 是否已移除 `沿原尺`、`EXCESS`、`FLOW OUT` 等內部術語，四格規則是否一般投資人看得懂。

## D. 短影音

檢查：

- EP47：`docs/self-media/podcast/ep47/shorts.json`、`transcript.json`、`asr-fixes.json`、`recording-corrections.md` 與 `rendered/shorts-render-receipt.json`
- EP47 是否已排除「正的負數」矛盾段落，費城／晶豪科等確定 ASR 誤字是否已修正；3 支是否各自有完整問答與結尾。
- EP48：`docs/self-media/podcast/ep48/shorts.json`、`recording-corrections.md` 與 `rendered/shorts-render-receipt.json`
- EP48 第二支字幕是否把口語「大盤 3.73 個百分點」明確校正成「贏大盤 3.73 個百分點」，且仍保留原話稽核軌跡。

## 回覆格式

先給四列：`A PASS/BLOCK`、`B PASS/BLOCK`、`C PASS/BLOCK`、`D PASS/BLOCK`。接著只列仍會誤導觀眾或破壞證據鏈的殘留項目。最後列出你實際讀過的檔案；不得宣稱主持人視覺簽核、發布完成、MP4 完成或 Notion 完成。
