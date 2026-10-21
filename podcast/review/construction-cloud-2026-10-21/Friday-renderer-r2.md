# Friday renderer 具體修正輪（r2）

## 執行身分與來源

- Cloud 原生工作目錄：`/workspace/jcv-podcast`
- host：`1226353e018e`
- checkout 顯示的本地 branch：`work`（Cloud checkout 未提供名為 `p3/friday-completion-20261020` 的 ref；未冒稱為原主機 checkout）
- 開工 HEAD：`3607c4e6db8ed8efc8fc27aafde05e0b7d2688ff`
- 開工 tree：`1757d00b2a4dd1e4a4f4cff6f13a1e17eb570504`
- 實際讀取 `AGENTS.md`、repo/podcast index、repo 內 podcast skill adapter 與其指向的 `.claude` skill，以及 fixture、coordinator、writer lease、renderer/prereview source。此 Cloud 沒有 MCP graph 查詢結果，因此不聲稱查過 graph。

## 根因與修正

1. 第一輪以每個 process 自己的 `performance.now()` 當起點，child 每次 import 都把合成時間重設到同一 fixture epoch。review child 已經完成後，下一個 issue/audit child 反而可能得到更早時間，破壞 review → issue 因果序，符合 native diagnostic：`PREPARING: review must finish before issue`。
2. r2 改為在 parent 還原 native `Date` 後只取一次 `wallStarted`，parent 和所有 child 都以同一公式 `fixtureEpoch + NativeDate.now() - wallStarted` 計時。這保留未來 Friday authority 時間、自然前進及跨 process 單調性；沒有 sleep、沒有改正式 2 秒 settle gate、沒有加 timeout/skip。
3. 三個 defect fixture 原先在 coordinator 已持 `.worker-lock` 時，直接呼叫 renderer 而沒有傳 runner 的 private `JCV_CARD_WRITER_LEASE`，所以提早撞 `CARD_WRITER_BUSY`。r2 依既有 runner/fixture 契約把 `options.env` 傳給 `prepareDraft`，並在 production callback 明確核對 capability 是 64 位 lease 且與 owner 相同；沒有刪鎖或改 production gate。
4. 三個負例新增 anti-false-positive assertion：付費 review 呼叫仍必須為 0（calls 只能是 `production`）、結果不可含 `CARD_WRITER_BUSY`，並須含各 defect 對應的 prereview 訊息；因此 writer busy 不再能替 defect 測試擋過。

## 驗證紀錄

- `node --test --test-name-pattern='fixture clock' podcast/tools/lib/friday-prereview-qa.test.mjs`：exit 0，1 test / 1 pass / 0 fail / 0 skip。此非 browser 測試實際啟動前後兩個獨立 Node child，後一個 `Date.now()` 必須大於前一個，證明 child 不會重設 epoch。
- `PLAYWRIGHT_BROWSERS_PATH=0 npx playwright install chromium`：exit 1。官方 Playwright 套件要求的 Chrome for Testing 151.0.7922.34（playwright chromium v1234）來源 `https://cdn.playwright.dev/builds/cft/151.0.7922.34/linux64/chrome-linux64.zip`，五次官方下載皆回 `403 Domain forbidden`；沒有繞過 network policy、沒有使用 stub。
- `PLAYWRIGHT_BROWSERS_PATH=0 node --test --test-concurrency=1 podcast/tools/lib/friday-prereview-qa.test.mjs`：exit 1，0 pass / 4 fail（該次在新增獨立 clock test 前）。正例與三個 renderer defect 例都精確停在缺 Chromium：`Playwright bundled browser 不存在 ... chromium-1234/chrome-linux64/chrome`，不是產品綠證據。三個負例 diagnostic 的 `calls` 均為 `["production"]`，且已不再是 `CARD_WRITER_BUSY`；因 renderer 在開 browser 時即失敗，Cloud 無法抵達各自 prereview gate。
- `PLAYWRIGHT_BROWSERS_PATH=0 node --test --test-concurrency=1 --test-name-pattern='missing-QA' podcast/tools/lib/friday-prereview-qa.test.mjs`：exit 1；同樣精確停在缺 Chromium，diagnostic 是 `carousel_single_draft_blocked` + browser missing，`calls=["production"]`，沒有 writer-busy 假陽性。

## 尚待 native 真 Chromium 複驗

Cloud 不能把上述缺 browser 結果說成修復完成。請 root 在真 Chromium 且 `PLAYWRIGHT_BROWSERS_PATH=0` 的原生環境依序重跑兩套 focused tests，再跑完整 46-entry `npm run test:friday`。應特別確認：

- full pipeline 不再於 `friday-release-audit` 出現 `PREPARING: review must finish before issue`；
- 原始 prereview renderer 正例的 async tracker 可實際越過正式 2000ms settle gate；
- missing-QA / wrong-number / OS-fallback-drift 分別命中自己的 prereview 拒絕，並且 paid-review 呼叫數為 0；
- 完整 suite 的 total/pass/fail/skip 與 exit code由 native 實跑原文回報，不沿用 Cloud 猜測。
