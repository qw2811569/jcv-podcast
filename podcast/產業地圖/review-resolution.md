# Codex × Claude 審查收斂紀錄

資料截點：`2026-09-01(Tue)`。本檔記錄第一輪 `claude-review.md` 的修正落點；第二輪獨立複驗見 `claude-recheck.md`。

## 本輪：90 分鐘講座與每月延伸（2026-09-08(Tue)）

作者修正本場規格為 90 分鐘內完成，含專業案例、學員互動、持倉看板示範與訂閱／社群入口。高雄、臺北用同一份內容；成果好再每月延伸。下方「六堂各 55 分鐘」保留為歷史記錄，已由本節與現行教案取代。

### 已落地的修正

- `#lecture` 八段 8／10／20／8／12／10／8／14 分鐘，最後 14 分鐘再分問答 9、行動 5。主案例 AI 需求 → 高階 CCL，重電對比；六鏈完整推導轉為教師與課後研究庫。
- `#lecture-poll` 用 100／134 的教學預算投票，選錯仍揭示正確計算；`#lecture-demo`、`#lecture-next` 接已驗示範與每月延伸。條件接力、九月至二月研究窗及價格數線各負責一件事。
- `#trade-map` 先比較原主線與候補，接一條半年時間軸；36 格研究表預設折疊，移除產業列跨月長線與尾箭頭。月份切換不建立持倉，原主線未失效時也能比較新候補，退出後無合格候補可留現金。
- 六鏈新增「30 秒先懂」與產品 → 生意 → 公司 → 練習的四站導覽；資料口徑與金融標籤優先中文，沿用精巧線稿與色系。修正暖紙主題的章節與小字對比，不降低既有門檻。
- Claude 提出八段時程、投票與 CCL 主案例，Codex 採納；Codex 撤回其未驗證的受眾反應與轉換保證，將專業取捨、持續追蹤改為首場待驗的設計假設。每月照實復盤成立／待驗／撤回，不強迫認錯。
- CCL 的 Q2 簡報與月營收加總屬來源形式差；同期間、幣別與合併範圍仍可對齊。三家規模順位不代表全市場或報酬排名。Claude UI 複驗發現 `ranking_metric.note` 未上畫面，已在比較區直接渲染並加回歸測試。
- 修正 AI 伺服器單機／整櫃定義與毛利／費用分層；封裝整體良率與逐站條件良率分開；重電變壓器／開關設備功能及認列／預收／收款分開；PCB 漲價先算原料占比。原來源與歷史樣本口徑保留。
- 獨立 Codex 審查抓到 Amkor 把高階分類營收與公司獲利混寫。按[官方 2026Q2 公告](https://ir.amkor.com/news-releases/news-release-details/amkor-technology-reports-financial-results-second-quarter-2026)分回分類營收／公司整體獲利，未將整體獲利歸因到高階分類。
- 練習冊真實 CCL 資料與虛構 A/B 算例分列；100／106 的新計畫 R 分別為 6／12，原 R 不隨現價改寫。36 欄是可共用資料的檢查項目，並非工時或持六家公司。沒有產品披露維持待驗，實質惡化、價格退出另判。

### 審查證據與本輪界線

- 真實 Claude Opus 原提案與 Codex 反駁：工作區 `.tmp/course-wave-numberline/lecture-90-claude.md` A–D；其後 E 為另一個真實 Claude Sonnet 的 UI 實看與 Playwright 反例。舊 55 分鐘作業被中止的 session 不計為本輪通過。
- 獨立 Codex 六鏈語意複查：工作區 `.tmp/course-wave-numberline/plain-course-audit.md` 第三輪；原生 Claude 最後收斂以 `.tmp/course-wave-numberline/lecture-final-review.md` 實際結論為準。
- 四個本機 gate：`verify.mjs`、`verify-wave-timeline.mjs`、`verify-trade-numberline.mjs`、`verify-course-teaching.mjs`。新反例在瀏覽器記憶體注入「持有中／半年滿倉」標籤，必須被同一研究標籤檢查拒絕；未造整個 repo 複本。
- 示範產品與正式付費方案尚待作者確認，群組有效入口、價格／試用權益及登入後保存／讀回是開講前待辦；公開 DEMO 不代表完整付費產品。此處沒有宣稱已完成商業交易或取得轉換成果。
- 發布結果另以本輪收尾讀回記錄為準；本機圖像與 SSH 檔案核對不能冒稱已登入的遠端瀏覽器驗收。

### 本輪最終內容驗收

真實 Claude Sonnet 最後逐條同意六項修正，另以獨立 Playwright 腳本讀回 CCL 口徑並實看截圖；原文結論為「教材可交付，GO；商業入口待主辦確認，開講前補齊」。Codex 實看桌機主路線、接力區與 CCL 口徑，重跑完整 `npm --prefix docs/self-media run check:industry-map` 全通過。

- 資料 SHA：`0805b589faec2c791e18cea6e7c129f78c86144e9f209d6f67f6762679b8494d`。
- QA source tree SHA：`d2b2a50ae002b345817d69a93c3f06ba1e6a211040c987f50532f8b2a55ce403`。
- 凍結十檔發布包 SHA：`33cb9d4b19f412e942fce1497356effcec7c08bb58e120a1b90435538194803c`。
- 完整重播與發布讀回以後續紀錄為準。本機 gate 全綠不取代 VM 重播與獨立發布核准。

### 本輪固定網址發布讀回（2026-09-08(Tue)）

已發布至 [90 分鐘講座固定入口](https://34-80-207-76.sslip.io/podcast-cron/industry-map/#lecture)。獨立 Codex agent 先核同 VM replay 再給精確包的 GO-publish，root 才執行原子切換；發布後由該 agent 另行 SSH 讀回。

- Live release：`industry-map-33cb9d4b19f412e942fce1497356effcec7c08bb58e120a1b90435538194803c`，十檔逐一符合凍結 manifest，index SHA `52192bbc08ada6c154b0bf70fd742b91e88b1d10ac3bc0f8ed8726d420c08356`。
- `#lecture`、`#lecture-demo`、`#lecture-next`、`#trade-map`、`#price-risk` 與 90 分鐘／兩地共用／每月延伸內容均在 live bytes 中。
- 舊 `6824ba96…` release 與 index `26334b3d…` 保留。未改 nginx、服務、排程、持倉或認證；HTTPS 未登入仍 401、原 Basic realm 與 no-cache 保留。
- 首輪 replay 的私有回滾測試已過，但舊 `/tmp` 回執遭 `fs.protected_regular=2` 阻擋，未切 live。窄改為私有 stage 寫入後原子換精確回執；新 runner `d51880b17253cfd6022dbdc3f93a74d6b523b9f21f5c1b71daeb4c61c5b82d02` 經獨立複審，第二輪七項拒絕負例、實際 ERR 回滾與新回執全部通過。未放寬系統權限。
- 原始證據：工作區 `.tmp/course-wave-numberline/lecture-replay-v2.log`、`lecture-publish.log`、`deploy-audit.md` 最後兩節。第一輪失敗 log 留存，不以後來成功覆寫失敗證據。
- 本機桌機／手機／投影檢查與線上十檔 hash 一致；本輪線上驗收方式為 SSH 加未登入 HTTPS，未宣稱已登入遠端瀏覽器驗收，亦未驗收付費開通或入群。

## 以下為 2026-09-01(Tue) 歷史審查

## B1–B12 修正對照

| 原 blocker | 修正結果 | 機械防退化 |
|---|---|---|
| B1｜GPU 無實物流、採購誤標需求 | AI 使用者、雲端採購者分成兩個節點；新增 `purchase`，雲端商付款與加速器模組交付 ODM 分成兩條 edge | 必要 `purchase`／`physical` edge |
| B2｜總圖把上課順序畫成依賴方向 | 移除無語意 rail；桌機改成〔N2／HBM／PCB〕→封裝→AI server→電網的拓樸排列，課程序號只留徽章 | Playwright 比較各節點 x 座標 |
| B3｜基本面與股價層拉平 | 基本面六引擎、財報收據、股價三變數分三層呈現；補回政策／CapEx 與預期差 | JSON ID exact-order assertion＋UI 6／3 計數 |
| B4｜投影證據標籤太小 | `待驗映射`、事實／推論、日期、區塊標籤在投影模式放大 | 1366×768 computed font-size ≥14px |
| B5｜SoIC／CoWoS 拓樸過度簡化 | 保留 SoIC 可獨立匯入後續整合，也新增 SoIC 堆疊體「可再進」CoWoS 的非必經路徑；載板與最終測試拆開 | 三條高風險必要 edge＋DAG／connected check |
| B6｜IC 載板跨兩堂重複計算 | PCB→先進封裝新增 IC 載板實物流；PCB→AI server 只留系統板；兩堂節點互指同一經濟層 | global edge＋COUNT ONCE 文字 assertion |
| B7｜大甲多寫未驗品類 | 刪除「閥件」；fact 只重述年報兩句原文，廣義廠務映射另列有界推論 | 公司 ticker 全鏈掃描、role 負向規則、canonical 年報 URL |
| B8｜日期／FY 口徑 | 無刊登日的台電頁改由有發布日公告承載 fact；NVIDIA、Micron、Nittobo FY 全補日曆期間與狀態邊界 | fact date 對來源發布日；FY 句子必含「日曆」 |
| B9｜Hero 到 AI 區配色斷層 | 移除全幅亮／暗輪替；Eigengrau 固定為 field、Milk Toast 為研究 plate，五色鎖定並拆開 mark／surface accent | active CSS／JS／JSON／SVG hex allowlist＋computed surface assertion |
| B10｜新視覺未接樣式與 mobile overflow | 補齊全市場雷達與實物拆解 24 個動態 class；1254px 圖固定 `width:100%`，六張 SVG 真正接入各鏈 | desktop／768／390／1366 overflow、river／layer 計數與互動 assertion |
| B11｜關鍵個股缺競爭力與收據主詞 | 六鏈各三張卡，共 18 張；拆出競爭力、收據主詞、結構化收據依據、為何列入候選、下一個驗證與撤回研究 | schema 強制欄位／一手來源、收據依據與階段相容矩陣、六鏈 ticker 順序、每卡唯一目前收據位置 |
| B12｜名次誤導、暖紙對比與截圖競爭 | 只有共同指標的選定 CCL 三家顯示 01–03；其餘改 A–C。移除主視覺 lazy load，暖紙 role token 與全 DOM 對比收斂 | 兩主題 computed WCAG AA、截圖前全圖解碼、投影暗底、最小 11px 收據字級與三種 mutation calibration |

## 課堂深度

- `course-plan.md`：六堂各 55 分鐘，共 330 分鐘；證據四級從第一堂開始，不留到第六堂才教。
- `worksheets.md`：六堂都有計算題、worked example 與陌生產業遷移題；所有公司與數字都標示為教學假設，非真實公司。
- AI server 先教的理由改為結構依賴：HBM 規格、PCB grade 與電網需求都需要先有平台／機櫃這個共同主詞，不是熟悉度或投資排序。

## 可重跑證據

- build：`build-data.mjs` 同步產生 file:// bundle 與一手來源包，兩者綁同一個資料 SHA。
- 本機 verifier：schema、來源引用、日期、FY、選定高風險語義 invariant、bundle freshness、桌機／平板／手機／投影、鍵盤與 overflow。
- 最新通過：`VERIFY_PASS chains=6 data_sha256=2b975b42e6e4afc945036f99243483188d4bb082cce317ba33a58a2691a97be4 source_tree_sha256=12a69b2c8cffc614fc1e833c70794031a7f32de2ef287138ac182bbce0ff35f2 viewports=desktop,tablet,mobile,classroom`。
- 截圖是視覺複核證據，不宣稱跨環境像素級決定性；`qa/manifest.json` 把 26 個 source／gate 檔案與 10 張當次截圖綁在一起。verifier 在每次截圖前驗證字型與全圖解碼，source 漂移時須明示 `UPDATE_QA_MANIFEST=1` 重拍，再以正常模式重跑比對。
- 校準：在可拋棄複本分別注入色盤外 `oklch()`、把鴻海未拆營收改標題材營收、塞入「穩賺／低接」指令句、修改 source 而不重拍，palette、收據相容、公開語意、QA manifest 四條 gate 均會紅燈；複本已移至回收筒，未影響工作樹。

## 邊界

- verifier 是本機可重跑檢查，尚未接 GitHub Actions，不能稱 CI 或 release gate。
- 語義 gate 釘住本輪高風險不變式，不是能理解所有自由文字與所有合法 edge_kind 的通用證明；來源與教學語意仍需人工審查。
- 課程母版可獨立使用；EP51 的市場 pack、owner 持倉 actual、逐字稿、標題與兩張 Wednesday 圖卡仍依錄音／發布流程補齊，不能把課程完成誤稱整集發布就緒。
