# R2 Draft PR 建議

本檔只備妥 PR 文字與 read-only Git 比對，未建立／更新 PR，未派 CI 或修改產品。Root 建立前再核遠端 HEAD、當前看板與 source 接受範圍。

## 正確 base 與差分

建議 `base=p3/system-completion-20261023`（PR32），`head=p3/system-completion-r2-20261024`。現 head `84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`；PR32 source `f121923dbff2d12d067d3d3b47c8538159008307`；default `migration/podcast-standalone-20261007` 當前已核 `61be6aef29358dc57aba4f2d418f32c22cb59350`。

| 比較 | 真 merge-base | diffstat |
|---|---|---|
| PR32 source → R2 | `f121923dbff2d12d067d3d3b47c8538159008307` | two-dot＝three-dot：1,758 files、+352,091／−136 |
| PR32 source → R2 產品／CI 範圍 | 同上 | `.github`／`scripts`／`podcast/tools`／`package.json`／`deploy`：34 files、+5,545／−128 |
| default → R2 | `0fc991e5bb5d517f790adc12b54345b51a86b205` | two-dot：8,156 files、+2,274,166／−2,329；GitHub three-dot：8,131 files、+2,274,128／−1,008 |

R2 是 PR32 source 的後續，不是 default 的單純快進。直接對 default 開 PR 會混入前層施工與證據，且 default 有來源分歧；本輪先保持可審查的 stacked 關係：R2 → PR32 → PR29 → default。之後合併前層／重定 base 時必須重新核 tree 與適用 CI，不以今日 SHA 的綠燈覆蓋不同合版。

完整命令、stdout/stderr 與時間：[r2-pr-comparison.json](ci-readback/r2-pr-comparison.json)。沒有為比對新建工作樹、fetch／merge／rebase 或跑測試。

## 建議 title

`修復 Podcast 研究來源、原生製稿續接與 CI（R2，待整合驗收）`

## 建議 body（Root 應依最終實際 source 重寫，不夾本文件操作歷史）

```markdown
研究供料與製稿續接需要在使用時保留來源綁定及事件證據；這份 R2 整合已受審的來源重驗、歷史 web resume、事件 context、Friday CI 休市輸入與 portable PNG decoder 修復。EP66 的口播稿、Notion 與 19 張審稿圖卡已另行交付；整套自動製作仍待正常流程與原生入口驗收。

本 PR stacked on #32，base `p3/system-completion-20261023`。目前 source `84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`；原 main、前層候選及各輪負件保留。

- 當前 source 的四個 required jobs 尚無同版完整結果；維持 Draft、nativeAllowed=false、formal=false。
- 後續 calendar／MISSED-STOCK 正常流程與 Claude 桌面製稿接線另依接受原件整合，再固定最終 source/tree，核四 job、完整 checkout witness 與 runner cleanup。
- Pi 的局部 source 接受、focused 測試及 EP66 審稿交付各按原範圍記錄；手機、通知、自然觸發、staging 與正式環境仍待各自實證。
```

Root 建 PR 可用結構化 GitHub 工具；若用 gh，body 寫獨立原文檔再傳 `--body-file`。不要重用舊 PR32 的 CI 摘要當本 R2 結果，也不偽造三方 GitHub 人類 review。PR 建立／推新 source 可能自然觸發兩 workflow；先查自動 runs，避免再 dispatch 重複整套。

這份 draft body 只描述目前 `84ee22d7`，不是未派工的新 supplemental workflow 已完成。若 Root 後續採新 source，title/body／SHA／差分／結果需一併更新。
