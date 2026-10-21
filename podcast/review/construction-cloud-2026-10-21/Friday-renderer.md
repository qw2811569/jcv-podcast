# Friday-renderer Cloud 施工簡報（2026-10-21）

## 執行身分與 checkout

- native `pwd`: `/workspace/jcv-podcast`
- host: `94f8cb956aac`
- repo: `/workspace/jcv-podcast`
- branch/status 起點: `work`，clean
- HEAD: `59a09c661ab1e73d57a37801ae4f432f3f924e49`
- tree: `1f4ce954ed3161def9f58813cb5584c9ec8ee2d5`
- 這是 Codex Cloud 私有 sandbox，不冒稱 `/home/chenkuichen/app/jcv-podcast` 或 `jcv-code-dev`；沒有原主機 shared context、MCP graph、VM、GCP、Notion、Telegram 或真人驗收證據。
- 已讀實際 `AGENTS.md`、`INDEX.md`、`podcast/INDEX.md`、三個 ownership source，以及 renderer 使用的 `forecast-role-rendered-text.mjs`。可用 skills 清單有 `podcast-episode`、`imagegen`、`openai-docs`、`skill-creator`、`skill-installer`、`review-agent`；本次不是 episode 製作觸發詞，未啟用 episode skill。

## RED 與唯一根因

起始 source SHA256：

- `podcast/tools/friday-prereview-qa.test.mjs`: `8785014c86e12209f81a8e912e7833e82985a335fd35165d581049d71d966012`
- `podcast/tools/lib/friday-prereview-qa.test.mjs`: `c724b350c24d3650c3ff774ab30a5308eb16d51e6ff26a7407d538c4643dfc93`
- `podcast/tools/lib/friday-prereview-qa.mjs`: `e509d09248948697154646b1ae827be960bbbece9246c7eb19a8d1e995937601`

產品的 rendered-text settle gate 同時有 browser 內 `performance.now()` 與 Node coordinator 的 `Date.now()` 兩個真實 deadline。Friday fixture 卻用 `t.mock.timers.enable({apis:['Date']})`，且 child `NODE_OPTIONS` preload 也把 `Date.now()` 永久固定。也就是：browser/font/mutation settle 走真實 monotonic clock，但 test coordinator deadline 走不前進的 synthetic wall clock。完整 suite 的負載改變只會暴露這個 clock-domain 混用；約 1630ms 不是正式 2 秒 gate 應被放寬的證據。

直接 RED：

- `PLAYWRIGHT_BROWSERS_PATH=0 node --test podcast/tools/lib/friday-prereview-qa.test.mjs`
- 初次 exit `1`，`4 total / 3 pass / 1 fail / 0 skip`，總耗時 `10643.978441ms`。
- fail 是 Cloud 缺真 Chromium；但初始 fixture 原樣可見 frozen Date injection。修正過程若只 reset Date 而未維持 `instanceof Date`，三個負例會穩定重現 `FRIDAY_TIME_INVALID`（duration 約 1.63–1.71 秒），證實 clock injection 是 producer，而非正式 renderer 的 2 秒 gate。

## 修復

只改兩個 ownership test：

1. future authority 時間仍固定在 `f.now` 的 epoch，但以 `performance.now()` 差值讓 `Date.now()` 與無參數 `new Date()` 真實前進。
2. parent fixture reset Node frozen MockTimers 後安裝 progressing Date，並保留 `f.now instanceof Date`，避免 authority 型別 gate 被測試替身破壞。
3. child preload 同樣改成 progressing synthetic Date，普通 shell→lock→tick→通知 route、payload checkpoint、EP65 union 與 production 2 秒 gate 均未改。
4. 加入正向回歸 assertion：40ms 真實等待後 fixture wall clock 至少前進 20ms。既有 missing-QA／wrong-number／OS-fallback-drift 三個 fail-closed 負例仍保留；沒有 skip、timeout 增量、重跑取綠或 gate 放寬。

`podcast/tools/lib/friday-prereview-qa.mjs` 未改：source 分析確認是 test clock injection，不是 production renderer bug。

## 修復後檢查

- `node --check podcast/tools/friday-prereview-qa.test.mjs`：exit 0。
- `node --check podcast/tools/lib/friday-prereview-qa.test.mjs`：exit 0。
- `git diff --check`：exit 0。
- `PLAYWRIGHT_BROWSERS_PATH=0 node --test podcast/tools/lib/friday-prereview-qa.test.mjs`：exit 1，`4 total / 3 pass / 1 fail / 0 skip`，總耗時 `11643.530535ms`。三個負例全通過且不再有 `FRIDAY_TIME_INVALID`；唯一 fail 是環境沒有真 Chromium。
- `PLAYWRIGHT_BROWSERS_PATH=0 npx playwright install chromium`：exit 1；Playwright CDN 五次皆被環境 proxy 以 HTTP 403 `Domain forbidden` 阻擋。
- `apt-get install -y chromium` 只裝到 Ubuntu 的 snap trampoline；此容器沒有可工作的 snapd，`/usr/bin/chromium-browser` 無法啟動真 Chromium。沒有把這項環境限制改成 skip。

因此本 Cloud sandbox 無法誠實執行要求的兩套 browser test 與完整 `npm run test:friday` 綠燈；完整 suite 需要主責在已有 Playwright Chromium 的原生 runner 依原命令重跑。本線不以 fixture 冒充 10/23 自然日程／通知 D3 證據，也不宣稱正式驗收、發布或跨模型審查。
