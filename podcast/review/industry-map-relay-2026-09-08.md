# 產業波段接棒呈現修正 · 2026-09-08(Tue)

## 作者本輪指示

撤下獨立 94／100／112 假設價格教具，將進退場整合到半年產業波段主圖；畫面不能暗示六鏈同時配置或每月必換。由真正 Claude 與 Codex 互審，同一份 90 分鐘課供高雄／臺北使用，保留每月延伸。固定網址與登入保護維持。

## 三個問題的證據結論

- 月份是查證窗口，沒有已驗證的六鏈逐月輪動預測。主線條件維持時可跨月延續；候補須通過獲利新證據、價量與風險、扣除成本後優勢的比較。健康原主線也能比較機會成本，退出後資金可留現金。
- EP51 的 AI 伺服器研究結論是 `mixed`／`no_call`，沒有提出伺服器建倉主張。實錄與 `data/industry-map-series-state.json` 對齊；9 月公布的 8 月營收先重驗，11 月集中比較第三季獲利與現金。原 roadmap「要到這裡才可能升級或撤回」是真正文案缺陷，已修為週週更新、事件到來隨時檢查。
- EP53 原排先進封裝來自 `prepare-industry-map-week.mjs` 的下一個未講 `first_pass` 教材選取，並非動能排名。EP53 `input_refs` 為空、動能與觀點仍 pending；沒有研究依據可把排課說成「現在封裝接棒」。本輪補約 2 分鐘回看 EP51 義務，不改已錄進度、實際持倉或捏造 EP53 研究。

現有公司研究截點為 2026-09-01(Tue)，事件日曆為 2026-09-02(Wed)。本輪修改日不冒充行情更新日；既有描述性歷史壓測也未驗證本教學流程的含成本策略績效。EP53 status 的兩個來源 hash drift 屬既有研究準備待處理項，本輪未用 prepare/finalize 偷改 state。

## 成品與測試

- 主圖為一筆假設資金的甲材（高階 CCL）／乙板（ABF 載板）／現金三角色，兩家公司明示虛構，產品層不同。候補只是演練角色。
- `#price-risk` 保留舊連結相容，落在 `#trade-map` 的三步流程內：價格或核心論點任一觸發 → 退出；事前減碼條件觸發 → 降曝險；否則比較候補三關。資料未公布不自動當利空。舊算術 DOM 與 JS/CSS 引用完全撤下，舊資產檔暫留磁碟供歷史對照。
- 六月份查閱不改教學輸入／結果／角色。選單一次查一鏈；36 格研究表與原六卡完整日曆都預設折疊，真點 summary 可達。
- 新增短版隨捲動結果，勾選後不用找頁尾。完整結果保留原因；三尺寸真點確認短標題可見且不遮輸入。桌機／手機配色沿用中性紙面與細線。
- `npm run check:industry-map`（self-media repo）四個 gates 全部 exit 0。來源樹 SHA-256 `1aec320371e3c98256a1ba6937fda6bfe57ad399e29af437e627cd6955116fe3`；原資料摘要 `0805b589faec2c791e18cea6e7c129f78c86144e9f209d6f67f6762679b8494d` 不變。
- 整合規則 64 組 × 1366／390／375：每尺寸續抱 7、減碼 8、退出 48、接棒比較 1；兩條 OR 退出各自壓過候補優勢。覆驗鍵盤、重設、月份隔離、日曆來源、無全頁橫溢與 runtime error。
- 獨立 `relay-independent-qa.mjs`：原版三尺寸 RED、新版 GREEN、三個原 DOM 還原 mutation 各 RED、fresh context GREEN。12 組真操作摘要與結果同步可見、舊深連結可用。

專項圖 `產業地圖/qa/relay-desk-{1366,390,375}.png` 為去除 sticky 定位干擾的全元素靜態構圖；真實 sticky 操作另以 `.tmp/course-wave-numberline/relay-visibility-*.png` 及 JSON 座標證據驗收，兩者不能混用。

## 協作與發布收據

真正 Claude Opus R2 對 Codex R1 反駁，Codex R3 回應，Claude Sonnet R4 簽 D1–D6 並改四份教案。Codex R5 再抓出 R4 落地的三項矛盾並修正；最終 R6 內容／圖片／runtime 複審另記實際回執。原始逐輪對詰在 `.tmp/course-wave-numberline/relay-redesign-discussion.md`，不能只拿第一次簽名當全部完成。

凍結包 SHA-256 `cb0f1e40ac7e29b30d46d822b32f0a9b70c955ccc1871b0ddbddbb1a9553b983`，10 個靜態檔；manifest `ad5da730c73973c34e0a6d9e34f9f6ea07c2e66f9911ceb5bdeb9aa22b3ec838`；發布 helper `0c3542979be51bccf484b046cbcbefc52e983b1db279c797d50f00d4937ae50a`。基線 release `33cb9d4b…94803c`／index `52192bbc…8356`。發布前需真正 Claude 最終複審、獨立 GO、同 VM replay 與 rollback 反例；回執未齊時不宣稱上線。

Claude R6 已自行跑兩支專項 gate、政策反例並讀三尺寸圖，明文「我同意 R5 與當前成品」，無成品 blocker。Codex R7 補正其「同層換層」誤用：CCL 與 ABF 是不同產品層，成品已寫正確；另將靜態構圖與真 viewport 覆驗分列，不以截圖工具副作用代替可見性證據。

VM 已完成同包 replay → 獨立 GO-publish → 原子切換。七類壞包／基線反例與真正 ERR 私有指標回滾全部通過，正式版切到 `industry-map-cb0f1e40ac7e29b30d46d822b32f0a9b70c955ccc1871b0ddbddbb1a9553b983`；十檔切換前後 SHA 全 OK，舊 `33cb9d4b…` 保留。replay log SHA `bb52baf932df917980572e5d89dedfc75f4172a7ff37244a222e9fa09b2f353b`；publish log `dbfa2222777cb9c4e90c8990a7d8d93ac91653df1c249df99b1d8711128d116f`。

固定連結：[半年產業波段與進退場](https://34-80-207-76.sslip.io/podcast-cron/industry-map/#trade-map)。未修改登入設定、服務或其他系統。

遠端實檔已獨立覆驗：`relay-live-qa.mjs` 透過 SSH 從正式 `cb0f1e40…` release 抽取十檔至記憶體，逐檔與 frozen manifest 對帳，再交隔離瀏覽器渲染。三尺寸共 21 組真勾選、短結果可見且不遮輸入、六月份狀態隔離、重設、36 格與圖例、舊錨點、折疊庫皆 PASS；必要資源 404／pageerror 為 0，測試前後十檔 hash 與 current pointer 不變。舊 release 留存，外網無憑證 HTTP 401、Basic realm 與 private/no-cache 保持。此方法驗實際遠端檔案的 runtime，未登入外網 UI；圖片／字型攔截，未將此 run 冒稱外網圖片視覺審查。Root 另讀完整 verifier 與手機真操作截圖。

真正 Claude 原生 Artifact 已在同 ID `1c6b1176-c19e-40a8-bb2a-4ac1198bce5c` 完成 read → publish → read，平台顯示 `owned by you, private`。完整讀回 114,291 bytes／SHA-256 `b37c720af973372d43cc55bb21f0d71c5fd798af50f4645f44225efe7798f1ac`；核心正文逐字對齊窄修來源 SHA `0f54def663de957c6f384e86bbb7319cc2862fd901464a922687e826ff260830`。五處窄修包含 W01 伺服器回看、W09 承接每週追蹤、W10 撤除十一月限制、價格附圖改整合進退入口、頂部 CTA 改主線／候補／現金。完整 25 週日期保留，其餘 22 週正文與原版相同。平台未提供精確更新時間，不填推測值；最新版身份與来源回執維護於 `wednesday-artifact.md`。

目前狀態：本地成品、真正 Claude 互審、獨立 runtime、VM 發布與遠端實檔覆驗、原生 Artifact 同 ID 私人版本讀回皆完成。本輪沒有把教學排程轉成交易訊號，未更新個股即時行情、實際持倉、episode state 或排程。
