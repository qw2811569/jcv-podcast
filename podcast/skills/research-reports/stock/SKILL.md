---
name: jcv-stock-report
description: 韭菜之聲「個股完整研究」報告：台股單一公司（或兩檔對照）的完整基本面研究，含產業段、公司四件套、三情境 DCF、估值尺與溢價拆帳、消息面合約經濟學、籌碼與量價、反方劇本、追蹤開獎表，輸出 cream／橘／墨色 1080×1527 版型的 PDF（向量文字）與逐頁 PNG。觸發語：「做 XX 個股報告」「分析個股 X」「完整了解 X」「深度研究 X 這檔」「幫我做 3711 研究報告」「X 跟 Y 比較」。X 必須是可辨識的台股公司或代號。產業、族群、類股、供應鏈請改用 jcv-sector-report；公司名兼產業名（例：「台積電供應鏈」）先問清楚。只要單一數字、新聞摘要、純技術線圖或簡短問答時不要用本 skill。
---

# 韭菜之聲・個股完整研究

`SKILL_DIR`＝本檔所在資料夾（App 裡通常是 `/mnt/skills/user/jcv-stock-report`）。
開工前讀完四份參考：`references/research-method.md`（研究方法與出口檢查）、`references/report-rules.md`（報告形狀、估值與文風紀律）、`references/design-system.md`（版面元件）、`references/data-sources.md`（取數與陷阱）。寫字前再讀 `references/voice-samples.md`。

## 0. 先確認三件事（缺了才問，一次問完）

1. **標的與形狀**：單一個股，或兩檔對照（Versus：必須給勝出者與資金切換條件）。對方說的是產業／族群 → 改用 `jcv-sector-report`。
2. **資料基準日**：預設最近一個交易日收盤；所有窗口、估值、籌碼都對齊這一天。
3. **封面圖**：本人有指定就用，沒有就用預設圖。
不要問研究方法上的事（用哪把尺、幾年預測），那些照 references 做，交覆核決定。

## 1. 準備

```bash
python3 $SKILL_DIR/scripts/env_check.py --offline
mkdir -p /mnt/user-data/outputs/<report_id> && cd /mnt/user-data/outputs/<report_id>
mkdir -p pipeline data model corpus exports
python3 $SKILL_DIR/scripts/tw_data.py snapshot <代號> --start <三年前> --asof <基準日> --out data
```
- env_check 結果是 READY-WITH-GAPS 時，把它列的缺口告訴本人（尤其是網路權限），能繼續的先繼續。
- 建 `INDEX.md`（形狀＝個股版、版本 v0、基準日、各 Phase 狀態）、`coverage.md`、`entity-map.md`。
- 原始資料留在檔案裡，對話裡只讀 `data/<代號>/summary.json` 與需要的片段，省脈絡空間。

## 2. 研究（照 research-method.md 的 Phase 1–7）

| 步驟 | 產物 | 出口 |
|---|---|---|
| 產業段七面向 | `corpus/sector-overview.md` | 覆核 B 挑錯後無 open P0/P1 |
| 公司四件套 | `corpus/research.md` 對應節 | 四格都 done 或 explicitly-unavailable（附查過哪裡） |
| data lock | `pipeline/data-lock.json` | `validate_ledger.py --datalock` PASS |
| 三情境 DCF | `model/dcf-input.json` → `dcf.py` | 兩套算法吻合、四層驗證報告齊全 |
| 消息面 | ledger 的 `type:"event"` | validator PASS |
| 估值尺＋溢價拆帳 | `corpus/premium-decomposition.md` | 拆帳相加／相乘不超過總溢價 |
| 籌碼＋量價 | `corpus/chips-momentum.md` | 窗口起訖日＋樣本數印出；判定詞附行為證據 |
| 三層接力賽 | research.md 一節 | 寫明每個工具管哪個決策 |

```bash
python3 $SKILL_DIR/scripts/dcf.py model/dcf-input.json --out model
python3 $SKILL_DIR/scripts/validate_ledger.py .            # 驗 pipeline/sources.jsonl＋sources.md
python3 $SKILL_DIR/scripts/validate_ledger.py --datalock pipeline/data-lock.json
```

**覆核（不 solo）**：分級與三欄理由、估值假設與情境參數、籌碼判準、方法選擇、自我設限——**定案前**各跑一輪覆核 A（自己重抓一手數字、對錨值）與覆核 B（找碴、反方、誤導風險），寫進 `corpus/reviews.md`，處理完 P0/P1 才往下。三個角色分開回合、各自重讀原件。這是同一模型的分回合覆核，交付時要照實標示；本人要求跨模型簽字時，照 research-method.md 紀律 1 把 review-packet 放 Drive。

## 3. 排版

1. `cp $SKILL_DIR/assets/skeleton.html report.html`，照 report-rules.md §6 的 12 頁表逐頁填；元件見 design-system.md。
2. 圖表用 `scripts/charts.py`（月營收、股價＋MA20＋情境線、估值區間條、法人增減），SVG 直接貼進 `.chart`。
3. 每句含數字的話都要能在 ledger、data-lock 或 model 找到出處；排版時新冒出的說法要先回灌底稿。
4. 渲染與檢查：
```bash
python3 $SKILL_DIR/scripts/render.py report.html --name "<公司名>-<代號>-個股完整研究.pdf" --no-install --png --contact
python3 $SKILL_DIR/scripts/qa_report.py report.html corpus/*.md
python3 $SKILL_DIR/scripts/validate_ledger.py --dates report.html corpus/research.md corpus/sector-overview.md
```
5. **error 必須是 0。** 接著先看 `exports/contact.jpg` 抓整體節奏，再逐頁看 `exports/preview/page-XX.jpg`：撞字、斷行孤字、表格對齊、留白、顏色是否暗示樂觀。warn 逐條處理或在交付說明交代。改完重跑，直到乾淨。

## 4. 交付

- 給本人：PDF（`exports/`）、`exports/page-XX.png`（社群用）、`<report_id>-corpus.zip`（整個工作目錄）。
- 交付訊息用白話寫：一句結論、分級與失效條件、資料基準日、哪些是 ACCEPTED-PARTIAL（缺什麼、影響哪個結論）、覆核方式（單模型三回合／跨模型）。
- 本人要求才存 Notion：資料庫「韭菜之聲·個股深度報告」，Notion 是索引，不是數字的權威來源。

離線檢查不證明資料網站可用。需要驗證網路時另跑不帶 `--offline` 的 env_check；兩種檢查與 render 預設均不安裝／不下載外部執行檔。缺少 Python 套件時由 app 依 `requirements.txt` 自行安裝；瀏覽器使用容器現有的 google-chrome，禁止下載 Chromium。若無 Chromium，可用 `render.py report.html --engine weasyprint --no-install` 只出 PDF；此模式沒有 PNG／contact／preview 與版面量測，須另開 PDF 每頁目視檢查，圖片未交不能宣稱完整交付。

## 交付前自檢（全部打勾才交）

- [ ] coverage matrix 零空格；unavailable 已降級對應 Phase
- [ ] ledger、data-lock、日期 validator 全 PASS；`confirmed` 都有兩個獨立來源且含一手源
- [ ] DCF 兩套算法吻合；終值占 EV 寫進報告；情境值標「非價格預測」
- [ ] 分級有三欄＋失效條件；市值 < 50 億元無 A 級且有防火牆警語
- [ ] 籌碼窗口起訖日與樣本數寫在頁面上；法人單位是張
- [ ] render.py error＝0；逐頁看過 preview；封面、結論、估值三頁單獨截圖也不誤導
- [ ] 報告裡沒有模型名、審查流程字樣、Markdown 記號、佔位符
- [ ] reviews.md 的 P0/P1 全 resolved；覆核方式在交付訊息裡照實寫
