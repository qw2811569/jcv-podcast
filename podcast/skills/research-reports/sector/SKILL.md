---
name: jcv-sector-report
description: 韭菜之聲「族群完整研究」報告：台股產業／族群／類股／供應鏈的完整研究，2–5 檔平權（每檔都做四件套、每檔一本 DCF、每檔一個籌碼判定），含產業邊界與價值鏈地圖、供需與循環位置、共同驅動與共同風險、可比 KPI、跨檔差異解釋、資金輪動與作帳時間節點，輸出 cream／橘／墨色 1080×1527 版型的 PDF（向量文字）與逐頁 PNG。觸發語：「做 XX 族群報告」「分析 XX 族群」「盤一下 XX 產業」「XX 這群股票怎麼看」「比較 XX 產業的幾家龍頭」「XX 供應鏈／產業鏈／同業比較」「XX 類股現在怎麼樣」。單一公司請改用 jcv-stock-report；公司名兼產業名（例：「台積電供應鏈」）或沒指定標的時先問清楚。X 是技術、商品、人物或總經主題（「AI 技術」「碳權」）時不要用。
---

# 韭菜之聲・族群完整研究

`SKILL_DIR`＝本檔所在資料夾（App 裡通常是 `/mnt/skills/user/jcv-sector-report`）。
開工前讀完：`references/research-method.md`、`references/report-rules.md`（特別是 §7 族群版頁面與出口七項）、`references/design-system.md`、`references/data-sources.md`；寫字前讀 `references/voice-samples.md`。

**族群報告的判準：每檔都建模、每檔都判定、每檔都跑四件套。** 一檔深＋其餘各佔一行，是個股報告披族群外皮，不合格（曾經整份重做）。

## 0. 先確認（缺了才問，一次問完）

1. **族群範圍**：本人指定的產業／族群名；若其實是在問單一公司 → 改用 `jcv-stock-report`。
2. **資料基準日**：預設最近一個交易日收盤，所有檔共用。
3. **封面圖**：有指定就用，沒有用預設圖。
成員名單**不要叫本人選**，照下面的納入規則自己提案，交覆核定案後再告訴本人名單與排除理由。

## 1. 成員名單（分析前鎖定，定案前送覆核）

在 `INDEX.md` 寫 `inclusion_policy` 與 `exclusions`：
1. **可否證的納入判準**：①主營業務就是該族群產品，或 ②對該題材有已揭露的直接曝險（營收佔比、產品線、認證狀態擇一）。逐檔寫命中哪一條、分層（核心／外圍／上游…）。
2. **存續狀態以交易所官方名單為準**（`tw_data.py` 的 company_basic），不以行情序列末日推論。
3. **排除也要寫理由**，列進 `exclusions`，讓讀者能檢查有沒有漏掉對論述不利的那一檔。
4. 「不可比」要有操作定義：業務結構、會計口徑或量級差異使同一組規則無法一致套用 → 標「集團代理」或「參考」，不評級、不進中位數，並寫出具體原因。
5. 至少 2 檔、至多 5 檔；母體超過 5 檔時依事前規則（營收曝險／市值／流動性擇一並寫明）取樣，完整排除名單揭露。

## 2. 準備

```bash
python3 $SKILL_DIR/scripts/env_check.py --offline
mkdir -p /mnt/user-data/outputs/<report_id> && cd /mnt/user-data/outputs/<report_id>
mkdir -p pipeline data model corpus exports
for c in <代號1> <代號2> <代號3>; do python3 $SKILL_DIR/scripts/tw_data.py snapshot $c --start <三年前> --asof <基準日> --out data; done
```
建 `INDEX.md`（形狀＝族群版）、`coverage.md`（req × 每一檔 × phase）、`entity-map.md`（每檔的母子結構）。

## 3. 研究（research-method.md Phase 1–7，族群版加嚴）

- **Phase 1 產業層**：七面向完整做（不是縮成產業段），產出 `corpus/sector-overview.md`。
- **Phase 2**：**每一檔**四件套。
- **Phase 3 DCF**：所有檔寫進同一個 `model/dcf-input.json`，共用一組 `rules`。**不可變項**（基準日、情境定義與數量、WACC 方法、終值方法、預測年數、稅率、終值資本支出對折舊比）所有檔一致；**可變的只有公司別輸入**（營收、營益率、折舊、淨負債、股數、beta），且由同一條公式從各自申報值推出。真要例外，登記到 `registered_overrides`（原因＋核准）並在報告寫明差異，否則 `dcf.py` 直接擋下。
- **Phase 6 籌碼**：同一窗口、同一判準套所有檔；集中度以占集保庫存比例為主、絕對股數為輔，同向才認列。
- **結構事實驗現況**：歷史併購、持股等事件要用近期來源確認仍成立，「事件日期」與「現況驗證日期」分兩欄；沒驗現況的只能放沿革或註腳。
- **小市值防火牆**：每張分級卡都填 `data-mcap`，render.py 強制檢查；若因故沒觸發，要在 reviews.md 明記人工補做並附證據。

```bash
python3 $SKILL_DIR/scripts/dcf.py model/dcf-input.json --out model     # 會印出並列快照表
python3 $SKILL_DIR/scripts/validate_ledger.py .
python3 $SKILL_DIR/scripts/validate_ledger.py --datalock pipeline/data-lock.json
```

**覆核（不 solo）**：成員納入排除、分級三欄、估值規則、籌碼判準、方法選擇都在**定案前**跑覆核 A（重抓一手數字、可指定補抽）與覆核 B（找碴、反方、誤導），寫進 `corpus/reviews.md`。兩位意見相反時保留雙方證據，另寫主筆裁定與「誰的理由對」。這是同一模型的分回合覆核，交付時照實標示；要跨模型簽字照 research-method.md 紀律 1 放 Drive。

**族群層出口七項**（缺一不得進排版）：產業邊界、價值鏈定位、供需與循環位置、共同驅動與共同風險、可比 KPI、跨檔差異的解釋、一句不指涉單一檔也成立的族群總結。

## 4. 排版

1. `cp $SKILL_DIR/assets/skeleton.html report.html`，照 report-rules.md §7 的 12 頁表填。結論頁每檔一張 `.gradecard`；價值鏈用 `.stack`；DCF 並列快照用表格；籌碼判定每檔一卡。
2. 圖表用 `scripts/charts.py`：估值區間條（每檔一列）、法人增減 `hbar`、各檔月營收年增。
3. 渲染與檢查：
```bash
python3 $SKILL_DIR/scripts/render.py report.html --name "<族群名>-族群完整研究.pdf" --no-install --png --contact
python3 $SKILL_DIR/scripts/qa_report.py report.html corpus/*.md
python3 $SKILL_DIR/scripts/validate_ledger.py --dates report.html corpus/research.md corpus/sector-overview.md
```
4. **error 必須是 0**；先看 `exports/contact.jpg`，再逐頁看 preview。族群版特別看：各檔卡片高度是否擠爆、表格欄寬、集團代理是否灰字且註明不進中位數。

## 5. 交付

- 給本人：PDF、逐頁 PNG、`<report_id>-corpus.zip`。
- 交付訊息白話寫：族群一句話、各檔分級與失效條件、成員與排除名單、資料基準日、缺口與影響、覆核方式。
- 本人要求才存 Notion（資料庫「韭菜之聲·個股深度報告」，報告類型選族群）。

離線檢查不證明資料網站可用。需要驗證網路時另跑不帶 `--offline` 的 env_check；兩種檢查與 render 預設均不安裝／不下載外部執行檔。缺少 Python 套件時由 app 依 `requirements.txt` 自行安裝；瀏覽器使用容器現有的 google-chrome，禁止下載 Chromium。若無 Chromium，可用 `render.py report.html --engine weasyprint --no-install` 只出 PDF；此模式沒有 PNG／contact／preview 與版面量測，須另開 PDF 每頁目視檢查，圖片未交不能宣稱完整交付。

## 交付前自檢

- [ ] 每檔都有四件套、一本 DCF、一個籌碼判定；檔數 2–5；inclusion_policy 與 exclusions 都在報告最後一頁
- [ ] 所有檔共用同一組 DCF rules、同一個基準日、同一個籌碼窗口
- [ ] 族群出口七項都在報告裡，有一句不指涉單一檔的族群總結
- [ ] 分級三欄＋失效條件；市值 < 50 億元無 A 級且有防火牆警語
- [ ] ledger、data-lock、日期 validator 全 PASS；render.py error＝0；逐頁看過 preview
- [ ] 報告裡沒有模型名、審查流程字樣、Markdown 記號、佔位符
- [ ] reviews.md 的 P0/P1 全 resolved；覆核方式照實寫
