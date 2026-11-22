# C02 S2 單一整合 Cloud 工單草案（尚未派工）

狀態：`PREPARED_NOT_DISPATCHABLE_WAIT_ROOT_ACCEPTED_FRESH_BASE`。本檔只備案，沒有實作、沒有 source 採用、沒有 Cloud/Pi/CI submit。owner 為 C02 source carrier/fence；真正 source 作者必走既有 `P3 cloud/dispatch.py` native Codex Cloud。controller 僅派工、回收原件與必要一次驗證，不當作者。你不是唯一工作者，不回退他人；先等 root 排他保留所有重疊 hunk。

## 依賴與派工前硬條件

1. S1 必須先經原 Pi thread `05a23126-0698-47a3-a147-e0cd01493812` 真 source 覆核並由 root 採用；S1 sealed reference `3333a607522f625708b7eaf38a8f5399feda29cb` 已由 root 真採三檔並推 `f709ca7c283e6e49c60012bdeb39e01574895d62`。
2. C04 必須用 root **真正接受**的 R3 或後繼完整累積 source，與 current C06/C08 同樹。R3 sealed reference `b7bea80311e31c20f82f43118504a04bd31f88a8` 已原 Pi REJECT（原59為57PASS/2RED），root採用0；R4 sealed `f690c0978cf92c3b2551b7a54842fc52f9210163` 已原 Pi 於 `2026-10-24T02:42:21.773Z` 真 `ACCEPT_NARROW`，其 subject 是 f709→R4final 完整累積9實變/10scope；仍待 root 真採用並合 fresh base，不由review代adoption。`109fe585...` 是 REJECTED 歷史，不是 dependency；原設計 report 中那條 edge 已由 controller/root更正。
3. root 合出新的 accepted base 後，另建隔離 S2 seed/branch；24 production paths、direct tests、manifest/contract/lock/fixture、S1/C04/C06/C08 protected hunks 全部重新 pin。`preparation.json` 的當前 pins **僅研究參照**，不是 future seed seal。remote=local 且本輪沒有重疊 source worker才可 submit。
4. root 明列本票金融 authority 層級。現行允許做全 carrier 與不相容金融前門具名安全拒絕；完整 S2/C02 Done 另須合法 forward financial calendar/source version＋policy/issuance lineage採用的真可用正例。不可自行補 owner/signer/amendment/policy JSON。

S1 source 覆核已於 `2026-10-24T02:03:10.518Z` native final完成，MCP正常退出，verdict `SOURCE_FRESH_PRIMITIVE_ACCEPTED_NARROW`；獨立Node24 65/65、既有controller24/24原件已核。作者optional test argv/交錯coverage瑕疵照留，不補第4檔。這是 primitive review，root已真採f709ca7c三檔，仍不能代S2/金融authority/native。

## 最小功能與相容性

建立明確 episode 的 durable、create-only、content-addressed binding B：schema/profile、episode/registry_air_date/selection_date、registry ref、required_date_range(start/end/purpose)、annual ref(year/bytes/SHA)、exceptions(date/bundle_path/expectedG)、previous binding ref。同 bytes pin no-op/inode守住；不是 mutable latest，不讀 `approved` 等自簽欄位。date range涵蓋 air date、execution window及checkpoint實用日。不同episode可合法各pin同G，但不能借別集B。

每個 artifact 用 checked companion receipt帶 artifact ref＋binding ref＋episode/date/purpose/G集合；closed market pack schema不塞未登錄extensions。brief用原 required_inputs typed `calendar_source_binding` receipt，builder/checker reconstruction一致，context保留。來源失效不能被 optional projection吞掉。freeze利用受驗brief receipt/明確合法forward profile；已consumed/issued/frozen不晚到重綁、不回簽洗白。

S1 fresh snapshot不是lease。保原 outer writer/producer/job→settlement鎖，**source leaf lock最後拿**；同一受控source root的合作writer與binding pin/writer final check共用同一實體鎖。在既有outer鎖內source鎖中fresh核registry/B/G/fullrefs/consumer pins，緊接下一筆protected mutation，再放source。不得source→outer，不跨 await/model/child CLI持source鎖。多階段各自再驗；source receipt不能解鎖跨child當lease。任意非合作OS writer原子性不在承諾內。

normal producer明確接manifest path/expected SHA、episode/date/profile，append驗證G後pinB；不得目錄猜adoption或annual READY繞過B。新profile未port入口在write/model前具名拒絕，不能silent annual/static fallback；pure歷史只讀helper保原API。

金融v2/v3 parser/resolver/policy/issuance/consumed replay保原exact行為與annual raw bytes；PIN02舊pure resolver依舊10/23是baseline。新前門看bound source視圖，不冒annual brand；舊authority不相容時 `CONTRACT_AUTHORITY_REQUIRED` 於stage/model/commit前拒絕，不造window/issuance/CASH/missed事實。合法forward版本尚未採用則本票留下具名 `BLOCKED_AUTHORITY`，不能說完整正例完成。checkpoint交易觀察新前門拒10/23閉市，純公告Gregorian與有限詞法不改、不自動挪文字。

## 精確 source 範圍（24 paths，僅必要 hunk，上限非必改整檔）

- `podcast/tools/prepare-research-mainline-calendar.mjs`
- `podcast/tools/podcast-mainline-preflight-trigger.sh`
- `podcast/tools/collect-market-pack.mjs`
- `podcast/tools/check-market-pack.mjs`
- `podcast/tools/lib/recording-market-pack.mjs`
- `podcast/tools/collect-editorial-intake.mjs`
- `podcast/tools/lib/editorial-intake.mjs`
- `podcast/tools/check-editorial-intake.mjs`
- `podcast/tools/run-slot.mjs`
- `podcast/tools/scan_biaotai.py`
- `podcast/tools/prepare-reveal-inputs.mjs`
- `podcast/tools/lib/trading-checkpoint.mjs`
- `podcast/tools/lib/research-mainline-job.mjs`
- `podcast/tools/check-research-mainline-strategy.mjs`
- `podcast/tools/post-close-trigger.sh`
- `podcast/tools/check-post-close-witness.mjs`
- `podcast/tools/run-cowork-handoff.mjs`
- `podcast/tools/prepare-cowork-materials.mjs`
- `podcast/tools/build-cowork-brief.mjs`
- `podcast/tools/check-cowork-brief.mjs`
- `podcast/tools/lib/podcast-author-context.mjs`
- `podcast/tools/lib/podcast-source-freeze.mjs`
- `podcast/tools/run-podcast-author-job.mjs`
- `podcast/tools/run-podcast-release-job.mjs`

新增或本票文件／專用測試：

- `podcast/tools/lib/calendar-source-binding.mjs`
- `podcast/tools/lib/calendar-source-binding.test.mjs`
- `podcast/tools/calendar-source-binding.integration.test.mjs`
- `podcast/tools/testlib/calendar-source-binding-fixture.mjs`
- `docs/contracts/trading-calendar-sources-v2.md`
- `podcast/tools/lib/podcast-author-context.test.mjs`

實存直接測試候選上限（派工前fresh核存在，實際只改涉及seam之檔，皆加具名 C02-S2 case）：

- `podcast/tools/build-cowork-brief.test.mjs`
- `podcast/tools/check-cowork-brief.test.mjs`
- `podcast/tools/check-editorial-intake.test.mjs`
- `podcast/tools/check-post-close-witness.test.mjs`
- `podcast/tools/collect-editorial-intake.test.mjs`
- `podcast/tools/lib/editorial-intake.test.mjs`
- `podcast/tools/lib/podcast-source-freeze.test.mjs`
- `podcast/tools/lib/trading-checkpoint.test.mjs`
- `podcast/tools/post-close-producer-lock.test.mjs`
- `podcast/tools/post-close-trigger.test.mjs`
- `podcast/tools/prepare-cowork-materials.test.mjs`
- `podcast/tools/prepare-research-mainline-calendar.test.mjs`
- `podcast/tools/prepare-reveal-inputs.test.mjs`
- `podcast/tools/recording-market-pack.test.mjs`
- `podcast/tools/run-cowork-handoff.test.mjs`
- `podcast/tools/run-podcast-author-job.test.mjs`
- `podcast/tools/run-podcast-release-job.test.mjs`
- `podcast/tools/run-research-mainline-job.test.mjs`
- `podcast/tools/run-slot.test.mjs`

禁止改 `closure-witness.mjs`/`market-closure.mjs` 的已接受S1 primitive、annual原件、legacy resolver/lineage/strategy/policy、SOURCE/native/M1/Permit、schema生成validator、method/IMAP、C14 duplicated tests/兩sharedfixtures、renderer/ranking/scoring/selection。若合法金融forward authority方案需要新增 version branch，必須root另外明確補最窄allowlist再派，不以本票授權改legacy。

只讀trace `resolve-market-baseline.mjs`、`podcast-biaotai-preview.mjs`、`lib/wednesday-market-projection.mjs`、`selection-validation.mjs`、`lib/hybrid-quadrant-selection.mjs`：證新profile到writer前受同B gate或before-port拒絕。C14 closure fixture已獨立修，不能改renderer或灌10/23假行情。

## 真 producer/consumer 接線與受保護邊界

| 邊界 | 必須證明 |
|---|---|
| mainline preflight→calendar `--write` | registry/manifest/date/profile驗明→append G→create-only pin B；錯來源job/model前止 |
| postclose→pack collector/checker→recording promotion | 既有producer.lock內draft與companion；TWSE/TPEx同窗sessions/as_of/raw gate；canonical前fresh |
| pre/post intake collector→snapshot commit/checker | 同episode/B/G/pack最後完整日；new-only與frozen規則守住，commit前fresh |
| run-slot→真Python scanner→promotion | prelaunch fresh、child只寫隔離staging；不跨child持source鎖；完成再核metadata/sessions並成對升格receipt；保verified-closure-last-session |
| reveal→strategy/checkpoint/mainline | 同range/B/G；checkpoint交易日閉市拒絕；舊issuance重播不重算；incompatible金融前門停 |
| mainline job stages→model→settlement commit | job→settlement→source順序，stage first mutation、每次model、journal/issuance/index前fresh；原annual/index/expiry保 |
| handoff→materials→research→writing/checker/context | 同typed binding receipt；正常caller reconstruction一致；writeBriefAtomic/context output前fresh，已consumed差異拒 |
| author context→method/source freeze→author launch | 同B/G；budget/attempt、freeze、每次launch前fresh；不可只model回來才RED |
| postclose witness/release/baseline/preview/Wednesday | operation witness不是authority；所有可達normal writer同B或before-port拒，歷史純讀走原contract |

## 官方來源參照（可用真原件，不冒新 producer/native 證據）

root `C02-official-readback-20261024/root-direct-official-source-readback.json` 已真HTTP200回讀雙市場，bytes與2026-10-23 native audit完全相同。TWSE PDF 113085B SHA `07cdb8663b36ad6a89f4568fd653f6bdb8c2699af60781187c1d8e77279cbd5f`，fresh retrieved `2026-10-24T01:55:00.844667Z`，舊native fetched `2026-10-23T05:12:45.281Z`。TPEx JSON703B SHA `5f4f06dbe27a1bf5c4cf8731dda35ad29e15a1338e8cf3e23cef15f53d0bc220`，fresh `2026-10-24T01:54:05.494118Z`，舊native `2026-10-23T05:12:45.303Z`。exactURL在上述原件，不猜ID。

PDF text363B SHA `7aa1cf01b845b86910d4e391e50578bf5871250261263ea97f037951d2f453f7` 為舊PDF.js extraction復用，同PDFbytes新核，不能寫今天新extract。不得補TPEx published時分、倒填retrieved time或改audit。年度表只10/26，不把10/23臨時閉市塞annual。保留舊403/parser/search負件歷史，但不再說direct官方原件缺失。Cloud fixture可用exact audited原件reference、真consumer資料須hash；合成行情只能標local test，不冒native/formal。

## RED→GREEN 與命令（新增具名測試，派前尚未存在／未執行）

先在安全scratch重播原PIN01/PIN02/FENCE01；產品拒絕與fixture setup錯誤分開，舊負件保留不覆寫。只記下真正source缺口RED。新integration逐邊界列實際CLI/argv、B/G、write/model counter、path/inode/SHA/budget前後與exit/streams。

1. `C02-S2-normal-producer-to-all-carriers-one-B-G`：真normal scheduler/calendar CLI→append/pin→collector/checker→intake→真scanner→reveal→checkpoint/mainline前門→materials/research/writing/checker/context→freeze，不能手造終點物件跳producer；同B/G/episode/purpose，checked雙市場才定10/22。
2. `C02-S2-PIN01-checkpoint-forward-profile-closure`：真normalizer/promotion新前門拒10/23交易觀察，純公告日期保；unknownprofile write/model0。
3. `C02-S2-PIN02-forward-window-source-or-authority-required`：新前門用範圍內例外或具名authority-required；舊resolver仍10/23/annualSHA不變；沒有合法forward authority不能spawn/issue。
4. `C02-S2-FENCE01-bound-drift-before-next-mutation`：一reader已讀、另一OSprocess改raw，victim下一pack/intake/brief/context/freeze/jobstage/issuance protected mutation0且nextMutationStopped=true，不只state RED。
5. `C02-S2-late-unbound-cross-episode-mixed-G`：late B、缺pin、foreign episode B、G1pack/G2intake/brief拒；原consumed/freeze/issue原件budget/inode不變；合法另一集各pin同G是正例。
6. `C02-S2-source-invalid-before-port`：annual/raw/text drift/missing、clone/selfhash、leaf/ancestor symlink、單市場/半日/錯日/撤銷矛盾/raw-role洗白均保protected write/model0。
7. `C02-S2-pack-last-complete-dual-market`：10/22完整雙市場samewindow/sessions/raw checker真正例；缺日/不同asof/PENDING/FAIL/假10/23row拒，保原數值及class gates。
8. `C02-S2-two-process-fence-at-append-pin-freeze-issue`：兩OSprocess barriers在初驗後、pin前、freeze/prespawn前、journal前drift；victim nextMutationStopped=true；busy不偷鎖，crash留intent不重花budget；sameG no-op inode。
9. `C02-S2-legacy-static-ordinary-readback`：原v2/v3/raw/issuance、普通Friday、annual10/26、static10/23→10/22保；release/Wednesday/preview normal入口同B或具名before-port拒；C04/C06/C08保全。

```sh
NODE=/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node
"$NODE" --test --test-concurrency=1 --test-name-pattern='^C02-S2-' \
  podcast/tools/lib/calendar-source-binding.test.mjs \
  podcast/tools/calendar-source-binding.integration.test.mjs
```

若Cloud原生只有Node22，照實保存作者runtime，controller回收READY後用既有Node24/Ajv8.20.0只做一次必要focused驗證；不全量install、不stub產品依賴。改動direct tests精確列入suite.json一次去重，pattern限定本票case；既有seam回歸按實際變動具名列entry/testname，不臨時全repo suite，不把分層counts相加冒unique E2E。原assert不可放寬。新binding primitive/locked path或原append相關碼真的變才重跑對應competition，不反覆無變部分。

## Done、交付與回退

- Source-stage只在所有矩陣入口同B/G或write/model前拒、至少一次真normal producer到合法既有consumer/freeze正例、cross-process nextMutationStopped、原SHA/已採C04/C06/C08保全後交可審封包。只有helper或before-port拒絕仍標精確partial。
- Full S2另必須合法forward financial contract/profile真正normal mainline/issuance正例；authority-required refusal不能代替。若缺authority，列原owner/契約與具名阻塞，不造授權。
- C02總Done還須S1接受、完整S2、C14同一accepted tree requiredCI/manifest/readback及N1部署採用與正常producer/consumer native全鏈。官方raw新回讀已具備，不能當native consumer完成；本票禁止VM/CI/model paid/native正式操作。
- 交native taskID、seed/ref/base、preflight/list/env proof、CLI exit/streams、READY/full.diff逐byte原件、actual production/tests allowlist、source/lock/oldnativeblob pins、每案真argv/exit/streams／counter與不變原件、source seal與從真正accepted base之完整累積source-onlydiff；original reviewer原thread一次真source接受審。controller不代簽、不merge。
- 只撤未採用delta/新profile啟用；不刪binding/G/history、issued/consumed/frozen、budget/nonce/locks，不改舊annual fallback掩錯；已採用來源沿原受控revision/recovery拒絕。C04/C06/C08 hunks不整檔覆蓋。
