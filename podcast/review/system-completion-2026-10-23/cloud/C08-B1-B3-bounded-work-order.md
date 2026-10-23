# C08 剩餘 B1／B3：待裁示的一次窄修

狀態：`OWNER_APPROVED / NOT_DISPATCHED`。本人於本次接續對話明確回答「核准這一次窄票」，核准題目為「只改 web-session helper 與測試兩檔，固定額度位置、以原件重建自審；一次真 Cloud 實作＋一次 Pi 覆核，失敗不再自動補修」。原唯一 R1／I1／I2 已用完，REJECT 不改，不以新檔名重置輪次；這是本人新增的一次窄票。尚未派工、修碼、重跑 G1／G2或 final freeze。

## 範圍與完成線

一位真 Claude Cloud 實作者；僅兩檔：`podcast/tools/lib/podcast-web-session.mjs`、`podcast/tools/lib/podcast-web-session.test.mjs`。實作一次，Pi 對凍結版獨立覆核一次，**零自動補修**；失敗保存即止。root 不在本機代修。原四 readonly 檔、raw3／來源凍結／guard／nonce／交易／EP65、全部原 REJECT／streams／driver 保全。

基底是原真 Cloud candidate `d91390529862a7a1cafe893c1c977aa6738c46d0`，不是 accepted source；controller 派送前須讀回真遠端 ref及六 pins。root 只採有原生 commit／完整 diff／當版獨立證據的 source。沒有第三個 provision CLI、服務、counter 或帳號平台。

## root 對 Pi 設計意見的決定

Pi 設計 thread：`a76698e0-9344-4ff3-a63c-5c0036980ba8`，報告 `C08-remaining-design-Pi/design-review.md`，原結論 DESIGN_REVISE 保留。採納其 context／race／provision 指正，下列契約取代提案的未定部分；這是 root 設計決定，不冒稱 Pi 已接受修訂後契約。

### B1 固定選址及 provision

1. `P=realpath(podcastDir)`，只接受直接的 `R/podcast`；`R=dirname(P)` 必須有同一 repo 的 `.git` regular worktree file或directory、Git top-level 精確等於 R、origin 身分正規化後精確為 `qw2811569/jcv-podcast`。fixture須建立同形狀的本地測試 repo，不設任意 stateBase／authority override。不能向上另找 repo或以 MODULE_REPO_ROOT選址。
2. `A=dirname(R)/.jcv-podcast-state/web-normal-authorities/sha256(UTF-8(P))`，canonical絕對字串、完整digest。同一 P 永遠同 A；安裝目錄、subject、session、packet、output roots、批准文字或環境變數不參與。先算 A，再核 binding.authority_root；不相等在任何新 reservation前拒絕。
3. 只提供獨立 controller provision export，不由 export/stage/readback/plan呼叫。provision不接受可選A；先核root/layout及安全祖先，再用不可覆寫的初始化標記／anchor發佈。已完成相同設定只重讀；衝突、非空未知目錄、partial initialization回具名錯誤。initialization未完成時所有consumer fail closed，不可自動刪檔／重置／重建。
4. 初次 provision僅允許受控新 subject／root。既有binding指另一已用或未知authority時，回 `AUTHORITY_MIGRATION_REQUIRED`，不建空A、不跟隨舊指標。不做authority搬遷、實機provision或恢復；兩端原件都不動。此次read-only盤點：main與整合podcast root均無 binding檔，`/home/chenkuichen/app/.jcv-podcast-state/web-normal-authorities`不存在；這只證目前指定路徑缺件，**不據此宣稱全球從未使用**。正式設定仍須另核原生狀態。
5. staging API的邊界是程式選址與受控provision，不是OS同帳號的任意檔案破壞防護。P搬遷、掛載別名及跨checkout合併額度不支援；不得當新零額度恢復方法。

### B3 immutable revision context及唯一生成器

1. 在新reservation前，於固定authority保存 content-addressed、write-once context；原reservation綁context digest。context至少含可驗packet core/manifest、packet_id、subject身分、歷史research exact bytes與receipt、當時merge base exact bytes或明確absence、當時兩份prior_adopted SHA/null、writing brief SHA。metadata均從真來源取得，不能從待驗derived反抄。
2. 新reservation/context用可辨版本，舊v1已用記錄不自動改寫或遷移；缺可認證context時回 `LEGACY_REVISION_CONTEXT_UNAVAILABLE`，保留原cap／bytes，不再reserve。原v1失敗fixture及原G2仍唯讀保全；新測試須有**新版本同版pristine r0／r1正例**及相同原攻擊，不能用全面禁用充修復，也不能假造舊版歷史來源可驗。
3. 共用deterministic builder以已驗raw3、context、最終勝者reservation為輸入，重用原 completeSelfReview及mergeReviewMarkdown，精確生成merged／envelope／receipt。逐byte比對作者四問、anchor、lessons、時間、blocking_findings及散文；只補原契約metadata。
4. retry、r1、readback、plan及競爭後第二NOOP共用validateLineage。驗證在NOOP journal／LINEAGE_READ／承認cap／新reservation前完成；foreign merged或envelope+self-review及receipt重hash均拒絕，foreign bytes／舊額度不動。
5. O_EXCL勝者決定後重新取其reservation/context生成derived；不能沿輸家observed_at、目前research／staged／review。SIGKILL-after-reservation精確續接、不另買；失敗不重寫receipt修白。

## 最低驗收

沿原B1/B2/B3/B4與guards；新driver／原始streams另存本票小目錄，不改92份舊原件。正負例必須走真exported consumer，無checker／runner注入。新fixture是LOCAL SYNTHETIC，不能稱帳號／native／formal。

- B1：同P用盡r0/r1後換自述binding+anchor+authority，stage/readback/plan拒絕且無新reservation；另一合法provision subject正常r0。固定A同binding跨output、換ID／換packet不重置；partial／race／未知舊authority不得空建。
- B2：r0/null、r1/exact-parent同bytes retry仍NOOP；錯parent／舊CAS不消耗、不改authority。
- B3：新版本pristine r0/r1可跨process、跨output及重建current source後按歷史context讀回；d22/d24同型foreign變更+receipt重hash於四出口全部拒絕。context/raw3/source／merge-base／priorAdopted／packet tamper矩陣不得漏；reservation已贏者續接使用自己的時間及context。
- B4：真selection→brief→freeze→writing prepare→promote→checker→packet/r0正例與原錯事件/錯日期/錯SHA反例保留；原四readonly pins不變。
- source/test六檔前後pins、舊原件不變；direct suites原stdout/stderr/exit與實際skip/cancel/todo回報，不借舊148數字、拼綠或執行fullCI。

Done限B1/B3新版source窄接受；原v1 REJECT與歷史context缺口明列。D1–D3、canonical切換、C14最終同樹CI／staging／手機／正式部署／自然交付均未因此解鎖。額外整合或部署不在本票，仍須原收斂／維護窗證據。
