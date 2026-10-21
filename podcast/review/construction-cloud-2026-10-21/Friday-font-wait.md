# Friday-font-wait｜Codex Cloud 實作回報

日期：2026-10-21（UTC）  
工單基準：`p3/friday-completion-20261020`／`3607c4e6db8ed8efc8fc27aafde05e0b7d2688ff`

## Native Cloud 現場

- host：`2ccc01ed0fe6`
- cwd：`/workspace/jcv-podcast`
- 實際 branch：`work`
- 開工 HEAD：`3607c4e6db8ed8efc8fc27aafde05e0b7d2688ff`
- 開工 target source SHA-256：`32bc82ba714485b82297b1f4cf5ed8d16cf24eefc38c677f2ae4f6abc77a6664`
- 修改後 target source SHA-256：`8a2649753b48ab3f49633eaed3d3f66af08bf74cfc6f08032475e852c5d681d7`
- 沒有可用／沒有查詢 MCP；本次只按 repo 原件與實際 source 核查，不聲稱查過 MCP。

## RED

先新增 `podcast/tools/lib/forecast-role-readiness.test.mjs`，Fake frame 以 `node:vm`
真正執行 production 傳入 `evaluate` 的 function。`document.fonts.status='loading'`，
`ready` 為永不 resolve 的 Promise；audit counters 全為零、quiet 已滿足。

```text
node --test podcast/tools/lib/forecast-role-readiness.test.mjs
tests 4；pass 0；fail 1；cancelled 3；exit 1
```

第一例不是 production 的 80ms 收斂錯誤，而是獨立 300ms test deadline：
`Error: test deadline 300ms exceeded`。這直接重現舊實作卡在 `fonts.ready`、外層 deadline
無法中斷的缺陷；沒有用重跑取綠。

## 小差分修正

- `waitForForecastRoleReady` 的總 deadline 改採 monotonic `performance.now()`。
- 每一 poll 仍重新查 popup、frames、frame key；frame callback 同步讀 FontFaceSet status 與
  audit snapshot，不再等待 `document.fonts.ready`。
- FontFaceSet 存在時只接受標準 `status === 'loaded'`；不存在時保留原 optional 語意；
  存在但 status 未知則 fail closed。
- 內部 observation 使用 `{ fontsLoaded, state }`，立即投影回原 `lastStates`，所以成功回值、
  timeout evidence 與 Worker error 的對外 shape 不變。
- 保留 production 預設 `2_000ms` 總預算、`120ms` DOM quiet、`25ms` poll 與
  `stablePolls >= 2`（即三次相同 frame key）；沒有 wrapper、沒有延長 deadline。
- Worker 仍立即拒絕；popup／額外 page、async counters、frame topology 與 finally dispose
  的保守條件均保留。

## GREEN 與涵蓋

Focused unit 最終涵蓋：永不完成 font 的 bounded rejection、loading→loaded、凍結 `Date.now`、
FontFaceSet absent／unknown、六種 async pending counter、loading 時 Worker attempt、popup 關閉
與 listener dispose、缺 tracker、持續變動 frame topology。測試使用短 options budget，沒有改
production 2 秒 guard。

## 邊界與未冒稱事項

- 未修改另一線的兩份 `friday-prereview` test/helper，也未修改 package、workflow 或 manifest。
- 現行 Friday runtime resource 與 deploy manifest 已列 production source，但新 unit test 不在
  runtime inventory；manifest 內既有 production hash 會因本差分變舊，依 ownership 留給 root 更新。
- 未操作 VM／GCP／Notion／Telegram／憑證／外部 checkout；未 push、merge 或 deploy。
- 本線沒有執行 Chromium/browser focused 或完整 Friday 790/789/1；不能把 Node unit 稱為
  native Chromium 證據。Cloud 官方 CDN 403 的既往情況也沒有在本線繞過或以 stub 冒充。
- Pi 子代理只做唯讀獨立 code review；沒有冒稱 Claude 或跨模型獨立驗收，也沒有宣稱整 repo 完工。

