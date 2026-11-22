### A．descriptor／receipt 最小表示
**只改新 helper＋prepare-calendar 顯式 forward branch；舊 closure-witness 全檔 byte-exact。**

descriptor 可定稿為 closed keys：
`{issuer,market,source_type,id,url,affected_date,scope,published,retrieved_at,raw_ref,text_ref,retrieval,extraction,import_ref,adoption_ref}`；所有 ref 都是完整 triple。**這是 K2 工程定稿建議，不是新增既定政策；YearView/B 頂層不變。**

- 固定兩 issuer、原 exact URL/type/id、10/23 FULL_DAY；publication 均 `{date:"2026-10-22",at:null,precision:"date"}`。
- retrieval 指向真 receipt，record selector 為 `markets[market=twse|tpex]`，核 URL/status/bytes/SHA；保原六位 retrieved 字串。
- TWSE extraction 指向 audit `originals[id=twse_pdf]`＋`twse_pdf_extraction`，核 PDF/text SHA、363B及 reuse 關係，不冒新 extraction。
- TPEx 核 `originals[id=tpex_detail]`；實際將 raw JSON `.data.content` 編成 UTF-8，須 exact 等於470B text，並驗全日閉市語義。
- 正常 import 在驗五 input 後產 create-only receipt；profile-adoption receipt 綁 Root 已批准的 profile 契約、正常入口選用、五-ref census及實際時刻。兩者不能循環引用尚未生成的 G/B，也不宣稱 K source accepted／owner 金融批准。annual 記 local import，不造 issuer fetch。
- 時間用 offset-aware 整數微秒比較，不能字串比較或截毫秒。

### B．registry／P/Q 與 fresh census
重用：
`loadResearchMainlinePolicyLineage({podcastDir,activeRef})`；
`assertResearchMainlinePolicyRefIsEffective(lineage,{episode,selection_date,policyRef,label})`。

前者驗 BASE→AMENDMENT及 authority；後者核該集有效版本，再明確要求原 effective v3。**沒有新增 owner 授權阻塞。**

registry 沒有可直接外叫的獨立 export；producer 既有 `inspectResearchMainlineJob` 提供 context，K helper 仍須重讀固定 `episode-registry.json`，核 active/exact episode、fri、air_date/selection_date。

每次 fresh 重建 census：registry、整條 policy refs、各 `revision.authority_ref`、五 official refs、retrieval/extraction/import/adoption receipts及其依賴；逐檔核 triple後重跑語義鏈，不能只沿用舊 lineage。既有 lineage ref 不驗 caller bytes，**新層必自行補驗**，尤其 B caller 的 path/bytes/SHA，不能 stat 後代填。

### C．K2 最小驗收 recipe
Node24＋既有真 dependency mapping；原 CLI 明確 root/profile/episode/manifest+SHA。以 seed-plan 五真 input、原 receipts/P/Q建立隔離10/30 registry：

1. `--check` 零 mkdir/lock/write；正常 import→年度G→完整B→固定pin→fresh reader。
2. 驗需求11/02–06、空 applied-exceptions合法；重跑同 bytes冪等，不覆寫既有G/B/pin。
3. 精確負例：五 refs逐一缺失/漂移；錯issuer/URL/id/publication/recordkey；raw→text不合；缺receipt/假adoption；正確hash但錯P/Q或effective版本；caller bytes錯；錯root/episode/profile/purpose/range；cutoff早於availability/import/adoption/bound一微秒；clone；已綁pin移除後不得optional降legacy。
4. 語義負例重算G/B以穿過digest門；drift案例保原pins。記實際錯誤及下一port零寫入；setup failure另列。

以上是**待跑 recipe，沒有動態RED聲稱**；雙OS/run-child/shell另票，K及STOCK全鏈／fullS2仍未接受。
