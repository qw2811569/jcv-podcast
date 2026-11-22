# K2-R1 正常來源核心：REJECT

**獨立裁定 REJECT；candidate source/API 不可交 V/S 當已接受核心。** 本輪不是重做設計、不是 source acceptance，也不是 Cloud/native/full K/S2 驗收。

## Subject／方法

- Accepted root：`p3-system-completion-r2-20261024`，HEAD `84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`。
- Candidate：`p3-calendar-normal-k2-20261024`，HEAD `180a40a2473928508e1120386d5d4a38150d5a07` 是 metadata seed。Package 指 native index tree `ff2314212c87f4554cf91533548caf40976a644e`，不是 commit；task `task_e_6adc4abb5d5883238aff58c2e1528f8f`，不混原空 source K2。
- 本輪核兩 source SHA/bytes 與 review-package 相符，另核 39 個有界 source／tests／作者原件／official refs／P_Q 等 before→after bytes/SHA/inode exact，兩 HEAD 不變。原 16 blobs／94 protected 是 controller 收件證據，本輪未冒稱重核全部。
- 完整讀 candidate helper、fixture、三新 test、指定作者 metadata；prepare 只作入口靜態讀證。**沒有跑 writer CLI／通知／focused5／完整 suite。**
- 動態只 import 真 candidate public APIs，用真候選 fixture factory 從 accepted root 複製五官方 input、原 receipts/profile/P_Q 到 OUTPUT/tmp；未改 factory/source，未 copy WT 或 stub dependency。只一份 fixture，baseline bank 存記憶體；逐例重設、變更 owned bank、重算 G/B/triples、同步 intent/PIN，官方 input/P_Q 原 bytes 不變。最後重設並刪自己的 fixture。

## 唯一實驗命令／runtime／raw

`Node24 --import <accepted-root>/podcast/review/system-completion-2026-10-24/C04-C05-R4/dependencies.mjs <OUTPUT>/probe.mjs`

Node24 絕對路徑：`/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node`；實際 `v24.13.1`、PID `4042378`，cwd=candidate，TMPDIR=OUTPUT/tmp，NODE_OPTIONS 移除。完整 argv/start/end/ns/exit、binary identity 在 `execution.json`；stdout/stderr 原流在 `probe.stdout`／`probe.stderr`。耗時 **209.269092ms**，**Node exit=1、stderr=0B**：exit1 是 harness 明確回報錯誤接受，不是初始化失敗。外層收件 Python exit0 只代表收件完成。

本輪 public fresh-reader 實驗共 **8：1 正＋7 負**，setup errors=0。沒有第二次重跑。`results.json` 保存每案 actual return、完整 caller/G triples、mutation 前 baseline、rehash 後 reader 前／後的 bank SHA/bytes/inode。原 bank fault 由 harness 寫入，不當作產品 mutation；reader 本身七案 bank 都未再變。

## 初始化正例與七個穿 hash 反例

P0：normal producer public `prepareCalendarSourceBinding(write:true)` 真返回 **WRITTEN**；`readCalendarSourceBinding` 真成功，11/02–06 query 的 `applied_exceptions=[]`。正常來源／P_Q／dependency 初始化已到真 reader，沒有 module missing／fixture setup 失敗。

以下均期望 **typed critical rejection**，實際全 **ACCEPTED_INVALID，返回正常 descriptor，未 throw**：

| ID | 唯一目標變更（必要連帶 rehash/ref 更新除外） | 被證缺口 |
|---|---|---|
| N1 | B.purpose=`INVALID_PURPOSE` | closed purpose 可洗過；獨立重現 CE01 一次 |
| N2 | G.scope.calendar_year=2027，其他2026 scope/annual不動 | 年度 scope 語義未重驗 |
| N3 | G.exception_inventory=[] | 固定 literal 被空 array 替代仍接受；不是刪整個 exception array 的測試 |
| N4 | TWSE published precision=date，at卻改成午夜 instant | date-only 的 null/time consistency 未驗；沒有真的取得午夜時間 |
| N5 | B.policy_ref 換為原 v2 policy 的正確 triple | 正確 raw SHA 的錯 effective policy 可過；原 P_Q 檔完全未改 |
| N6 | B.cutoff=10/24 `01:55:00.844666+00:00` | 比真 TWSE retrieval 早1μs仍接受；也早於原 import/adoption/bound，不能獨稱已隔離證明算術誤差 |
| N7 | owned adoption.entry=`OWNER_FINANCIAL_APPROVAL`，更新兩 descriptor 的 adoption_ref | 假 adoption 語義正確重 hash 後可過；不是真的 owner 批准 |

N1/N5/N6 改 B，N2/N3/N4 改 G再改 B，N7 改 own adoption再改 G/B；每例都重算 caller 完整 triple與 owned intent/PIN linkage，因此不是舊 digest／bytes 不合、未到目標。完整 reader 亦應核對正常 request/intent coherence；本輪不能把接受歸因於僅某個單一 if 遺漏。

**觀察層級：只證真 public fresh reader 接受不合法語義。** 沒有呼叫下游 writer/model，沒有證 nextMutation 發生，也沒有完成雙 OS/source-leaf fence。這已足 REJECT。

## 靜態缺口與可直接窄修清單

以下是候選 `lib/calendar-source-binding.mjs`，行號按本次固定 bytes。

1. **`fresh:136` 作完整重新驗證，不只 hash census。** 共用真正的 closed G7/B14/D15／aux validator，重驗 purpose、scope、source_as_of、inventory、exception日期/closure、descriptor publication/issuer/type/URL/id、request/intent/PIN linkage。PIN/intent 要核完整 path/bytes/SHA及固定 episode paths，不只比較 SHA。N1–N7 是此層漏驗的動態實證。
2. **`validateSources:91`／`sourceDescriptor:107` 修原件語義。** annual 現只 JSON 字串含1151026、不含1151023，改呼叫原 readonly `parseResearchMainlineTradingCalendar`及原 coverage/year檢核，不修改 annual或私有金融 brand。extraction :117 現以 `JSON.stringify(audit).includes` 找 id/SHA，必改 exact record selector、PDF/text363B真關係、TPEx `data.content` UTF8及閉市語義；retrieval/import/adoption/profile-contract 逐 ref與record/entry/census/時間關係都要 fresh重驗。這些修補也適用首建；不能只修 reader 的四個 literal。
3. **`policyCensus:124` 每次 fresh 重跑。** 現只有 producer 呼叫；fresh只讀 active P及兩 Q triples，未重新驗有效 lineage。以現有 readonly lineage APIs重驗 BASE P1→P2→effective P3及兩 authority的實際鏈；所有 transitive refs 納 census。registry snapshot triple immutable、current registry只驗該 E 身分；遵原 addendum，無關 active/status進度不能以全檔SHA誤判歷史B失效。沒有新 owner 授權 block。
4. **`micros:49`／`validateRequest:74`及 reader共用嚴格時間/range validator。** 不能依 `Date.UTC` 自動 rollover 當合法日期，須驗真日期、offset邊界及微秒；fresh核 source availability/import/adoption/bound≤cutoff。需求 union⊆B.range⊆G.scope；不是只寫死覆11/02–06、比較任意字串。N6實測的是漏驗時間序，不是已測到 micros 函式計算出錯。
5. **`readCalendarSourceBinding:153` 補原契約的 private provenance／deepfreeze／refresh／同步 source-leaf消費 API 槽位。** 現沒有 WeakMap／identity驗證；:156只有外層 Object.freeze，nested binding_ref與exceptions非遞迴freeze。clone測試只是 JS notStrictEqual，沒有產品拒絕證據。保留已做對的 caller完整 triple檢核；不要退回自行 stat 補 caller bytes。
6. **`prepareCalendarSourceBinding:166` 的 same-intent return移到同 source leaf 內。** 現在 `withLock:66` 之前便 `fresh`後回READY；重新取得 lock後必作同套 fresh，保原receipt/G/B/bound_at，不以等待前快照直返。同步 protected effect initiation／BUSY後fresh、optional/required固定pin讀口、刪pin後不得降legacy，仍需原穩定 API與具名測試，不能直接交 V/S。未實作的額外 generation/rebind可依 addendum critical unsupported，不必本輪擴大重寫 history。

## 可沿用／缺測與作者原件

- 真五 input factory、normal import/adoption→G→B→intent/PIN 主幹、來源及 P_Q 原件、完整 caller triple readRef、create-only寫法可保留，將共用 validator補入，不另造 mini inputs。
- explicit `--source-binding-request` own try/catch/lazy import 與 legacy else 可沿用；controller owncatch靜態PASS收件保持，本輪不跑 CLI通知、也未宣稱重驗任意argv。**舊 closure-witness candidate/accepted bytes 本輪獨立比對一致，繼續全檔 readonly**；不改 v2 rawSHA/JSON.stringify、annual/parser/lineage或舊金融重播。
- 作者 REPORT稱 Node24，`focused5-runtime.json` 卻真載 Node22.22.2；原 TAP29 pass/0 fail保留，不能改報告或當本輪Node24 focused5。本輪沒有跑 focused5。
- 原 fence名 one-microsecond、body只有 append twse_text；原 clone只是 identity不等；正常CLI pins檔是敘述、非實際G/B/PIN triples。都是原件讀證，不能冒測過。
- 窄修後至少重跑本8例；另補五refs逐一missing/drift、issuer/URL/id/recordkey/raw→text/aux語義、完整 transitive P/Q、時間合法性/offset等值與1μs邊界、range/episode/root/path、clone/深層mutation真正產品拒絕、same-intent leaf/BUSY後fresh、partial與已完成刪件區分、check零write/owncatch必要案。雙OS／其他callers仍是後續未證義務；這些缺測不能用作者29綠補成接受。

## 保存

`before.json`／`after.json`記39個有界 original identities與兩HEAD；`execution.json`記唯一probe命令；`results.json`／原 streams記每例 actual；`fixture-cleanup.json`記own fixture已移除。僅 OUTPUT新增自身檔案，沒有產品source/test/fixture修改、模型/Cloud/網路/通知/CI/VM操作。manifest自行排除自身，不作循環hash。
