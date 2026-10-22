# F5 checkpoint 5e0b93f：Root 三個同點反例

Root 原碼 consumer probe：`F5-root-reachability-probe.py`／`F5-root-reachability-before.json`。真 nonzero owner、`-I -B`，六 production source 前後相同，actual manager calls=0；不是 installed/native 驗收。前兩案用目前 repo 原件；第三案沿用作者明標 SYNTHETIC 的 custody/bus harness，真 `_prep_policy_holding` consumer。

1. **既有模板必拒**：`deploy/systemd-user-formal/jcv-podcast@.service` 原件有 `Description ... %i`、既有 ExecStart/Pre/Post 的 `%i`、`CPUQuota=100%`、兩個 log 路徑 `%i`；`_prep_expected` 對任意 directive value 的 `%` 一律拒，故真原件回 `PREP_FILES_UNSUPPORTED`。只在 probe 診斷文字替換 `%i`／`100%` 就通；沒有更改模板。請做閉合且最小的既有模板 parser 修正，Environment 的 specifier/reset/quote/duplicate/extra／EnvironmentFile/dependency/unknown directives 仍拒；不得改成假的 `/usr/bin/true` 模板或變更真正模板來躲驗收。新增直接讀原 repo 模板的正例，以及未知或有歧義 specifier 負例。

2. **真 manifest 過大必拒**：目前整合 manifest 是 80,123 bytes，作者原 branch 同量級；`_prep_read` 固定 65,536 bytes 上限，`_prep_hold` 尚未準備任何 unit 就拒真正 manifest。請以既有可信 reader／runtime manifest 有界政策修正合理上限，保留 strict regular/noFollow/original FD/size/hash/witness 及超界拒；加真 manifest 正例及 bound/truncation/drift 負例，不縮減 manifest／SOURCE28 或 coverage。

3. **index advance 未實作 C2 的 descriptor/baseline 限制**：目前 body 只有 schema/id/scope、完全沒有 baselineRef，真 consumer 仍接受 `NOBASE`；body 的 baselineRef 明指 `vault/candidates/unapproved.json` 也接受 `CANDIDATEBASE`。正常 verify_release 沒被本 probe 繞過，但這違反已採用 C2 的封閉 index-only 例外。請依同 closure `RELEASE_KEYS` 做必要 descriptor shape／schema/id/scope 檢驗，baselineRef 必為原三欄、vault/custody/path namespace 合格（不得 candidate 或 staging-service-prep）；不在此代驗 plan/CI/reviews/timewindow/Permit，也不新增 reader/driver/gate 例外。正例改成真正結構完整的 descriptor，另測缺/extra keys、missing/malformed/候選/prep baselineRef。維持 last-durable accepted 比較及 acquisition 永久封存。

以上是第一次 F5 source 修正，Pi 與 independent Claude 正在獨立審原 checkpoint；不因審查 pending 停掉已領 F6。請完成這三個窄修與必要測試後交單一 corrected checkpoint／exact diff／raw/count/skip；source/pins/VM/CI ownership 保持。Root 會取同點重跑原反例，審通後才 repin 和一次 final matrix。
