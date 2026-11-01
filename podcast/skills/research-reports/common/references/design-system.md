# 版面設計系統（cream／ink／orange）

所有樣式都在 `assets/report.css`，字型與圖片都在 `assets/`，**不要改 CSS 檔、不要引用外部字型或網址圖片**。
要調整單一頁，用元素上的 `style="…"` 微調間距；字級不得低於 15px（render.py 會警告）。

## 畫布與頁面骨架

- 每頁 1080×1527，`<section class="page" data-slot="…">`；內容放 `.inner`（上方留 58px、左右 72px），頁尾 `.foot` 固定在底部 34px。
- 內容底部要離頁尾至少 14px，否則 render.py 報「內容壓到頁尾」。下方留白超過約 420px 會警告：補內容、放大圖表或併頁。
- 每頁都有 `.wm` 直排浮水印（兩字，例如「估值」「籌碼」）與 `.foot`（左：品牌＋報告名＋資料基準；右：「本報告不構成投資建議」）。
- 起手式：複製 `assets/skeleton.html` 成工作目錄的 `report.html`，逐頁替換 `{{…}}`，用不到的範例頁刪掉、需要的頁照下方元件組合。

## 色彩與字型

| token | 色值 | 用途 |
|---|---|---|
| `--cream` | #F4EFE4 | 內頁底色 |
| `--ink` / `--ink2` | #1A1714 / #3A352E | 主文字／次文字 |
| `--grey` | #81796D | 標籤、註解、負值 |
| `--orange` | #E8500F | 強調、正值、頁題轉折 |
| `--orange2` | #F0A26B | 次強調、區間條 |
| `--card` / `--paper` | #EDE5D5 / #FAF6ED | 卡片底 |
| `--loss` | #625D55 | 虧損、負值（一律用它，不用橘） |

字型：內文 `JCV Sans`（思源黑體子集）、標題 `JCV Serif`（思源宋體 Heavy 子集）、數字 `Gloock`。
子集涵蓋 Big5 常用字與全部上市櫃公司名；render.py 會列出子集外的字，記得在 preview 確認沒有變方塊。

## 頁首三種寫法

```html
<!-- A. 敘事頁：§N＋標籤＋頁碼，下接大頁題（個股版常用） -->
<div class="sechead"><div><span class="secno">§4</span><span class="seclabel">DCF 三情境</span></div><div class="pageno">04 / 10</div></div>
<h1 class="pagetitle">算得出數字，<span class="o">不代表算得準未來。</span></h1>
<p class="lede">…</p>

<!-- B. 資料密集頁：小頁題 -->
<h1 class="pagetitle sm">外資先推，<span class="o">投信與融資接手。</span></h1>

<!-- C. 族群版常用：§0N＋右側長標籤，不放大頁題，直接進內容 -->
<div class="sechead"><span class="secno">§02</span><span class="seclabel">估值方法：兩個陷阱先講</span></div>
```

## 元件目錄

**分級卡**（結論頁；族群版每檔一張）——`data-code`／`data-mcap`（億元）／`data-grade` 三個屬性必填，防火牆檢查靠它們：
```html
<div class="gradecard" data-code="3236" data-mcap="43" data-grade="C">
  <div class="gh">千如 3236 <span class="chip hollow">外圍</span> <span>分級 <span class="grade C">C</span></span> <span class="small">市值 43 億元</span></div>
  <div class="cols">
    <div><div class="ck">為什麼看</div><div class="cv">…</div></div>
    <div><div class="ck">為什麼不追</div><div class="cv">…</div></div>
    <div><div class="ck">失效條件</div><div class="cv">…</div></div>
  </div>
  <div class="firewall">⚠ 市值 43 億元低於 50 億元防火牆門檻：本報告對它<b>不給最高評級</b>，並提醒流動性與籌碼集中度風險</div>
</div>
```

**KPI 列**：`.kpirow`（4 格；3 格加 `k3`）內放 `.kpi > .k（名稱）.v（數字，Gloock）.s（口徑・期間）`。

**警示框**：`<div class="alert"><b>粗體主張：</b>限定詞與補充</div>`——限定詞一定要跟主張在同一框。

**金句**：`<div class="quote"><p>…</p></div>`，一頁最多一個。

**DCF 情境列**：`.dcfscenario > .name / .value（含 <span class="u">元 / 股</span>）/ .desc / .tv（終值占 EV）`；負值情境在 `.value` 加 `class="value loss"`。
**情境卡**（族群並列或河流參考點）：`.scenario-grid > .scenario（基準加 .base）> .label / .price / .basis`。

**表格**：一定要 `<colgroup>`；數字欄 `class="num"`；第二行小字 `<span class="sub">`；不進中位數的列 `<tr class="proxy">`；資料密集用 `table.t.compact`。表下 `.note` 寫單位、`.src` 寫來源與取樣口徑。

**價值鏈**：`.stack` 三欄（層級／真相說明／代號 chip），每列三個 `<div>`：
```html
<div class="stack">
  <div class="stage">上游 · 材料</div><div class="truth">…</div><div class="badge"><span class="chip grey">6155</span></div>
</div>
```

**雙週期**：`.cyclepair > .cycle.dark` 與 `.cycle`，各含 `.tag / h2 / p`。

**時間軸**：橫向 `.timeline > .tl（.hot 已發生／.hollow 待開獎）> .y / .e`（5 格）；縱向 `.timeline2 > .tlrow（.hot）> .td / .tt / .tb`。

**風險格**：`.riskgrid > .risk > .n / .t / .d`，第五格加 `.wide` 橫跨兩欄。

**三層接力賽**：`.relay` 三格 `> .n / .t / .d`。

**階梯與尺**：`.ladder > .ladderrow（負值 .neg）> .lk / .lb（style="width:NN%"）/ .lv`；`.ruler > .rk / .rtrack > .rmark（style="left:NN%"）/ .rpct`。

**缺口格**（方法與限制頁）：`.gapgrid > .gapitem > .gk / .gv`。

**卡片**：`.grid2`／`.grid3` 內放 `.card`（`.paper` 淺底、`.dark` 深底）`> .roman（Ⅰ Ⅱ Ⅲ）/ .ct / .cb`。

**數字顏色**：正值 `<span class="up">+12.3%</span>`，負值 `<span class="dn">−18.1%</span>`。負號用「−」（U+2212）。

## 圖表

用 `scripts/charts.py` 產生 inline SVG，貼進：
```html
<div class="chart" data-chart-id="rev-3711"><div class="ctitle">月營收與年增率（億元、%）</div>SVG…</div>
<div class="src">資料：公開資訊觀測站月營收（FinMind 整理）· 2024-10～2026-09</div>
```
- `bar_line`：月營收柱＋年增率線（最後一根橘、負成長點灰）。
- `price_ma`：收盤價＋MA20＋水平參考線（情境值、成本線），參考線標籤自動避讓。
- `range_bars`：估值區間條（各方法低–高＋基準點＋現價直線）。
- `hbar`：法人／大戶增減（正橘負灰）。
圖寬預設 936（＝內容寬），不要用 CSS 壓縮高度；render.py 會檢查圖內文字互撞。

## 封面與封底

- 封面圖：預設 `assets/img/cover-default.jpg`。本人給了圖就放進 `assets/img/`，改 `.bgimg` 的 `background-image`。
- 封面三個 KPI（`.coverfacts`）：收盤價＋日期、倍數＋口徑、DCF 三情境「非價格預測」。族群版改成檔數、共同驅動、資料基準。
- 封底 `.back`：logo、報告名、報告 ID、方法與限制、免責全文。

## 看版面的方法

`render.py --contact` 會出 `exports/contact.jpg`（全部頁縮圖）與 `exports/preview/page-XX.jpg`（每頁原尺寸）。
先看縮圖找節奏問題（某頁太空、某頁太擠、連續幾頁長得一樣），再逐頁開 preview 看撞字、斷行、孤字、表格對齊。
