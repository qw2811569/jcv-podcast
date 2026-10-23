# O2 固定結果與來源審查

狀態：原 Cloud patch 因 producer／consumer 版本不相容拒收；controller 依 root 授權一次定點修正後，owned suite 35/35、exit0，交 Pi／Claude 反證。

真原件：task `task_e_6adae5507a6083238276edbebe7ba02e`，原生 READY／status0／diff0；來源 `ee1f967dab3a0c369d6616fac52178a30d437eaf`。原 full diff `O2-news-diff-20261023T044553Z.stdout`，SHA `ce7f1f05a67150ade0c3fd4d3c03abee0a864db95a7af74e87b260307ccd4249`。

## 實證拒收與唯一修正

- Cloud 將 envelope 改成 `research-news/v2`，但 `build-cowork-brief.mjs:1044` 只接受 `research-news/v1`。原 direct 34/34 可通過，真 producer→`buildCoworkBrief` 新案例則返回 `COWORK_BRIEF_BLOCKED`：`O2-controller-direct-test.*`／`O2-controller-red.*` 分開保留。
- 修正只保留原 `research-news/v1` envelope，並以 `url_normalization_policy`、`event_hint_policy` 的 `/v1` 獨立標版。兩項 policy 都進 fingerprint，舊未整理 cache 不冒新能力；已被消費的 manifest SHA／bytes 保護未放寬。
- 沿 Cloud 原最小整理：去 fragment、明確 utm／fbclid／gclid，保留原 link、functional query、path 大小寫；同 canonical 的全部 variants 保留 raw_ref／publisher／source／發布日與矛盾描述。
- 同日精確正規化標題只產 heuristic event hint，不刪不同 URL 文章；獨立性明示 `unknown_unverified`，不把轉載數當獨立雙證。

## 真 consumer 驗證與限制

- 新直接案例呼叫真 collector、現有 Friday integration fixture 與真 `buildCoworkBrief`，核 manifest 與每個 raw receipt 被綁 SHA，並驗 envelope 漂移為v2確實被原 consumer 拒絕。未改 consumer 程式或契約。
- 既有 consumer 仍驗代表 article 的 RSS 原件與所有 source receipts；新增 variants／event hints 是未驗證提示，consumer 不替它們簽語意或證據獨立性。不得把額外欄位存在當成研究品質。
- `controller-final-receipts.json`／`O2-controller-final.stdout`：35 pass、0 fail、0 skip，包含 tracking／矛盾／同公司不同事件、日期、來源與預算、安全路徑、TTL、已消費拒覆，以及真正 brief consumer。
- 此 consumer fixture 是既有 EP60 隔離材料；不能把它稱為 EP66 真原料／正式製作驗收。新集仍須走當版正常材料鏈。
- final source SHA／bytes 與完整／修正 diff SHA 見 `integration-source-manifest.json`。`O2-news-correction.diff`、`O2-news-final.diff` 均保留。
- 未加來源、OCR、平台、模型或請求額度，未改語意選股、稿件、排程、Notion／正式機；controller 未 git add／commit／push。
