# 成品導覽交付：韭菜之聲工作台｜成品導覽

- **作者：** Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`。
- **分支：** `claude/p3-b3-r2-native-source-0tu08o`（我自己的 Cloud branch）。
- **P3 來源：** 固定 `ee1f967d…`（tree `0240d39c…`），只讀、不改。沒有改任何 product source、test、workflow、pin、正式資料、VM 或排程。

## 原生 Artifact 狀態：**NOT_PUBLISHED（WAITING_NATIVE_PERMISSION）**

- 這個 Cloud session **有** `Artifact` 工具，而且已實際呼叫過 list、quickstart 和 read。
  - list 共 49 筆，沒有同名的「成品導覽」。
  - 同類名稱只有一份「韭菜之聲｜週三週五 Podcast 製作流程圖」（`https://claude.ai/artifact/PaXFXZa1gVENN8WeiCzkGg`，version `1790785243-fe95`，private）。讀過原件後判斷，它是 9/30 的靜態流程說明，不是成品導覽，所以**不沿用它的 ID，也沒有修改它**。
- 依 Root 指示，先 commit 可審的來源，**這次沒有呼叫 publish**。所以目前沒有 artifact ID、URL、version 或 readback；`native-artifact-receipt.json` 這幾欄都是 `null`。
- **預定發布：** 用 `Artifact` publish 這份 `product-walkthrough.html`（sha 見下表），建立新的 private artifact，不宣告任何 capabilities（沒有 connectors、downloads 或 runtime）。發布後再讀回核對內容 SHA，補完 receipt。

## 交付檔

| 檔案 | SHA256 |
|---|---|
| `product-walkthrough.html`（自足 HTML／CSS／JS；只從 Google Fonts 載入字型，失敗時退回系統字型） | `28e11ac819c2ed48baf16f99929f25002bacf33beb15526300df86ca29b3c77c` |
| `how-to-use.md` | `8741c46259aff4afcdd04cf5195f61bcacde210b9a39cf6f594554bb5b0e7715` |
| `native-artifact-receipt.json` | `4c521f9d46d241dc8f4faa6f626d2ac10c3cd409f5761b1eadb237947660215f` |
| `raw/local-browser-check/run.js`、`run.log` | `d483c7ce…`、`afdb5382…` |
| `raw/local-browser-check/phone390-light.png`、`desktop1280-dark.png` | `fb127572…`、`59ae1cc9…` |

## 實際驗證（Cloud 容器本機 Chromium 與 Playwright；**不是**原生手機驗收，也不是 Artifact viewer）

- **方式：** 把 HTML 包上與 Artifact 發布時相同形狀的 skeleton，以 file:// 開啟。Google Fonts 被刻意擋掉，所以 log 中唯一的 `ERR_FAILED` 就是那個字型請求。
- **兩種組合：** 390×844 淺色（切到手機檢視）、1280×900 深色。各實點一遍，結果見 `run.log`：
  - 首頁入口；
  - 缺素材情境：可以看到提示，「下一步」停用，按補上後繼續；
  - 兩稿比較，有 4 處差異標示；
  - A 稿修改並保存：保存後修改按鈕停用，顯示「修改機會已用完」；
  - 選 A、確認採用，再按一次確認被擋下（「不會重複採用」），B 的選取按鈕停用；
  - 錄前檢查 4 項通過；
  - 模擬錄完後試圖修改，提示「受保護」；
  - 圖卡篩「待補」剩 1 張；點開大圖，Esc 可以關閉；
  - EP65 歷史角落沒有可點的按鈕；
  - 週五 5 種情境與時間組合的提醒文字都符合規則；
  - 分頁上按方向鍵可以移動；
  - 導覽 9 步可以走完；
  - 全部重設後回到起點。
- **版面：** 每個檢查點都 `scrollWidth == clientWidth`，沒有水平溢出。
- **差異說明：** 上面是對前一版的實測，那一版的 sha 記在 `tested-wrapped-page.sha256`。之後只改了一行 CSS：手機上分頁列由橫向捲動改成換行，因為截圖中目前分頁被捲出畫面。這一行修改**沒有重跑**實點。

## 缺項與待辦

1. 用原生 `Artifact` 發布並讀回，補完 receipt 的 ID、URL、version、privacy 與 readback SHA。等 Root 讀完來源後安排。
2. 在原生 Artifact viewer、本人手機上實際點過。
3. 頁面內容全部是示範：沒有市場數字、本人交易、真 A/B 採用、錄音、發布、通知或 Notion 事實，也沒有動 EP64 的 13 份資產。正式能力的出處是 P3 計畫 A2、B1、D1、D3 與 P2 PR5（head `48110ae0…`）；P2 真手機到端仍待驗。
