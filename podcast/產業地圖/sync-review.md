# 課程／備課與新版產業地圖課表同步審查｜2026-09-11

> 本文是本輪較早的審查原文，不是最終狀態。後續已新增共用教材入口，使用者並已確認所有課程90分鐘；原文對使用者逐字要求的歸屬也經更正。實作與驗收以[本輪收尾紀錄](../review/podcast-contract-2026-09-11.md)為準。

範圍：僅本人擁有 `產業地圖/course-plan.md` 與 `lecture/新手投資講座/台股下半年實戰-奎叔私人備課教練.html` 兩檔，及其直接依賴（`產業地圖/verify.mjs`、`verify-course-teaching.mjs` 讀 `course-plan.md`／`index.html`，唯讀執行，未改動）。未碰 Cowork／稿件／registry／production-guideline／editorial-method／`tools/*.mjs`，未 commit／push／deploy。

## 初步立場

先讀 `industry-map-roadmap.md`（2026-09-11 定版）與 `review/curriculum-continuity-2026-09-11.md`（Codex／Claude 互審全文），抓出這輪課表的核心改變：**放棄「每月固定買兩三股、換一次」的輪動模型，改為原主線延續＋條件式候補比較**（roadmap.md:7、:20）；候補一律具名公司（roadmap.md 逐週段落）；估值 scope 洩漏問題（review 文件③）已在 `build-cowork-brief.mjs` 修正，跟我擁有的兩檔案無關。

我的初步假設：course-plan.md 大機率沒同步，因為它是 90 分鐘固定教案，容易還留著舊的「每月換主題」假設或候補名單對不上。

## 根據（實際讀原件）

- `course-plan.md` mtime `2026-09-11 03:00:25`，比 `industry-map-roadmap.md` 定版（`03:06:54`）早約 6 分鐘，屬同一輪修訂內，內容本身已對齊：
  - line 52：`每週三沿半年課表追蹤已採用的具名判斷及候補證據；本場90分鐘沿同一案例練方法，兩者不規定每月更換股票。` 已明講不強制每月換股，與 roadmap.md:7 一致。
  - line 50：ABF載板候補列「欣興、南電、景碩」，同 roadmap W02-W04（南電8046／欣興3037／景碩3189），公司集合一致；「日月光3711／Amkor是另一層,不能拿它們的倍數回答南電」也逐字對得上 roadmap W02 段落。
  - line 130：選題規則「看哪一條鏈在當月真的有新收據…不能預告『某月一定買某族群』」，跟 roadmap 反對硬輪動的立場一致。
  - §4.1「課程換主題，不等於換股」是把**教學主題輪替**（教案自己的六模組延伸場設計）和**實際持倉／研究判斷**分開處理，不是在講操作規則；沒有跟 roadmap 的新模型矛盾。
- `台股下半年實戰-奎叔私人備課教練.html` mtime `2026-09-10 01:16:42`，早於 roadmap 定版超過一天，是唯一真正有可能沒跟上的檔案。實查內容：全檔只在 EP50 事件驗收段落（72–95 分／自測第 15 題）提到南電／欣興／景碩，且是**已公開播出的歷史假說驗收**（2026-08-28 公開判斷、2026-08-31–09-04 固定窗，已發生事件），不是對未來持倉或候補地位的宣稱；沒有「每月換股」或任何跟新課表模型衝突的操作規則敘述（grep `每月|輪動|換股|固定買`，唯一命中是解釋控制組限制的無關句）。主案例（十年樣本、產業地圖方法論、籌碼與價格、四桌共同案例用 `[股票名稱]` 佔位）本身不綁定特定週次或候補地位，不受 roadmap 改版影響。

## 反駁 Codex 可能過度擴張之處

若 Codex 傾向「兩檔案都要動」，我的反證：course-plan.md 已在同一輪修訂中對齊（時間戳＋逐句比對證實，非巧合），私人備課 HTML 的南電／欣興／景碩段落是歷史事件覆盤而非前瞻候補宣稱，兩者都不需要改。若要硬改，最可能落入使用者已預警的反模式——「只加免責文字」（在已經正確的段落再貼一層警語）或「全部替換主案例」（把 course-plan.md 的 CCL 主案例換成 ABF 載板）。後者尤其該擋：course-plan.md 自己已寫明「選 CCL 是教學順序的取捨，未據此判定它會率先發動」（line 73），且使用者本輪明講「現有已驗教學算例保持，不假設所有主題即持倉」——換主案例違反這條直接指示，也違反鐵律 2（一次只做一件事，不順便擴大範圍）。

## 實際修改

無。兩檔逐句核對後未發現與新版 roadmap 矛盾之處，未動 production 內容。

## 驗證

- `node verify-course-teaching.mjs`（唯讀執行 Playwright，驗 `index.html`）：PASS——`90-minute route, interactive count-once poll, 6 extension modules × desktop/mobile, four-step route, correctly labelled exercises, projection, Chinese labels, no page errors/overflow`。
- `verify.mjs` 內 `validateCourseMaterials()` 邏輯（six modules、90分鐘 route、evidence ladder E1-E4、55分鐘舊制未回歸）單獨抽出跑：ALL PASS。
- `verify.mjs` 完整執行在 `validateQaManifestPreflight` 卡住（QA 截圖與原始碼樹不同步，要求 `UPDATE_QA_MANIFEST=1` 重截圖）——這是別的檔案（`data/chains/` 等，非我擁有範圍）改動造成的既有落差，不在本次授權範圍內處理，未動它，留給 root／Codex。

## 網站課表資料是否要同步

`產業地圖/index.html`（互動網站）的六模組與 90 分鐘動線是從 `data/chains/*.json` 產生，不是直接讀 `course-plan.md` 的文字；`verify-course-teaching.mjs` 已針對網站單獨驗證且 PASS，跟這次 course-plan.md 的審查是兩條獨立驗證路徑。因為 course-plan.md 本輪審查沒有找到需要修正的內容，沒有東西需要往網站傳遞；`data/chains/*.json` 不在我被授權碰的範圍，若之後真的要動網站資料，需另開任務並取得該範圍授權。

## 未做

- 未重跑或修復 `verify.mjs` 的 QA 截圖 preflight（超出授權範圍，牽涉 `data/chains/` 等我未擁有的檔案）。
- 未確認「新手投資講座-對外招生版.html」等公開招生頁（git status 顯示已被其他人改動中）是否也需要同步——不在我擁有清單內，未讀未動。
- 未部署、未 commit、未截大量圖、未通知 Cowork。
