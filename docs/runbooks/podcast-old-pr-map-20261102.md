# R22：舊 PR 與 release 對照

核對：2026-11-02(Mon) 03:37:42 +0800（Asia/Taipei）；release 固定為 `962237cde1241fa0ecbf9797c502176628bec8bc`。G10 只交文件，舊 PR 關單由原 Claude 決定。

本輪31支舊 OPEN PR，建議9支可關單、3支仍需要、19支擱置。這些是交 Claude 的逐支建議；本票沒有關單，也沒有把關 source 票當成產品／手機／發布完成。

## 範圍、比法與既有對應物

- 範圍：本票啟動前的 OPEN、編號小於 #84，包含 #70/#82；#84 backlog 與本日 G 組施工票另有 owner，不列舊票退休。
- metadata 先用 GitHub connector查 #84與open PR，再用 `gh api pulls`讀exact head/base。逐PR用Git objects的 `merge-base(base_sha,head_sha)`→head完整枚舉path，對release逐mode/type/blob比對。GitHub files API最多3000路徑，#29/#32改用Git完整枚舉3130／3279；未以API截斷算完。
- 祖先只證 source已包含。非祖先但blob不同，不能宣稱整包被取代；表中「擱置」保留原差異、額度與負件，需復用才由原owner做語意窄取。消失的檔案也不自動當成功退休。
- 既有對應物：V3固定Skill→method、DT1 feed、NativeDrive→discovery→tick→receive-only、scorecard exporter、原正式部署收據；不另寫第二套。
- 詳細snapshot、各PR head／merge-base、代表差異與來源SHA見[機械收據](podcast-old-pr-map-20261102.json)。完整path級比對保留在本機 `.tmp/lanes-20261102/g10-old-pr-map/pr-comparison-full.json`，可依下方命令重建；本機原件不是GitHub附件。

## 逐支建議

「同／異／缺」是該PR改動路徑在release的blob比較數；缺不代表刪除授權。PR均仍OPEN，狀態是查詢時快照。

| PR／head | 建議 | 祖先／同・異・缺 | 證據與交接 |
|---|---|---|---|
| [#7](https://github.com/qw2811569/jcv-podcast/pull/7) `570e36036a` | 可關單 | 否／0・1・0 | 非祖先；已逐hunk核320ffc2與570e360：v1主尺、站牌、同業／前瞻分開、缺料不講價格及舊估值帶警語均保留；站牌後續加強為截至評估日240日／線性內插，同業排除自身。屬文件語意承接，不代P1估值引擎已切換。 |
| [#10](https://github.com/qw2811569/jcv-podcast/pull/10) `36824d14ac` | 擱置 | 否／10・23・66 | EP64 reviewed-repair 舊 stack，仍有66個 PR 路徑未在 release；當年 code-only 部署與 formal:false 各自保留，接 R16／O02 核舊發布路線，不重送 R4。 |
| [#12](https://github.com/qw2811569/jcv-podcast/pull/12) `4b143cef85` | 擱置 | 否／10・26・66 | R5 Firstory 排除只修部分 classifier；非 release 祖先，66路徑缺。後來集中分類／新流程不能代 R5 source-scope 正式驗收。 |
| [#13](https://github.com/qw2811569/jcv-podcast/pull/13) `5f547e617a` | 擱置 | 否／0・42・219 | EP65 雙臂手機、P2 adapter 舊架構；release 無219個 PR 路徑。V3 改單一 app 製稿，不能為舊 OPEN 重建雙臂；手機本人採用仍 W07。 |
| [#14](https://github.com/qw2811569/jcv-podcast/pull/14) `7a3061772d` | 擱置 | 否／10・34・68 | 集中 Firstory classifier 舊 R6；68路徑缺，R6 STOP／formal:false 保留。新候選收件不等於舊發行五 gate 已閉。 |
| [#15](https://github.com/qw2811569/jcv-podcast/pull/15) `8609a9b940` | 擱置 | 否／10・35・68 | 錄後新 scope adaptation 舊 stack；binding 與同頁／音訊驗收未證，68路徑缺。新 app 卡片路徑不代原 adaptation。 |
| [#16](https://github.com/qw2811569/jcv-podcast/pull/16) `05e80e0645` | 擱置 | 否／10・39・75 | EP64 計分與 append revision 舊 stack；75路徑缺。R065 計分與本人已發確認沿真原件保留，不重新合整包或回改歷史。 |
| [#17](https://github.com/qw2811569/jcv-podcast/pull/17) `e20acb7d1d` | 擱置 | 否／10・53・85 | bug4/5 舊主筆／checkpoint stack；85路徑缺。author 改 app 不會證 checkpoint 語意已驗，現行日曆／內容由各原 owner 接。 |
| [#18](https://github.com/qw2811569/jcv-podcast/pull/18) `3c86ba80f6` | 擱置 | 否／0・2・3 | 舊 production-ops-units 工具3路徑缺；目前 unit inventory 由 R04、舊排程退休由 G7 接。不是完整 patch 已入 release。 |
| [#19](https://github.com/qw2811569/jcv-podcast/pull/19) `34975bbb20` | 擱置 | 否／0・77・166 | 舊 Friday 三組＋21/22告警 stack；166路徑缺。新卡片交付由 R12/R13、未來真開獎 W06，通知到端 W07 分帳。 |
| [#20](https://github.com/qw2811569/jcv-podcast/pull/20) `f468696eae` | 擱置 | 否／0・27・21 | 舊 admission/units 整合48檔中21路徑缺；不能把同名 bind/checker 當整包已採。原 native／release gate 待證。 |
| [#22](https://github.com/qw2811569/jcv-podcast/pull/22) `a28a299e8c` | 擱置 | 否／0・39・77 | 舊 decoder/attestation recovery stack；77路徑缺。EP66封包／模板完成不代 EP64 decoder/release 原門。 |
| [#23](https://github.com/qw2811569/jcv-podcast/pull/23) `31eb7c9516` | 擱置 | 否／0・2・3 | 舊 EP65 writer cap 的3個專屬檔不存在；單一 app 路線不再用該 writer。原上限負件保留，不藉新票重啟。 |
| [#25](https://github.com/qw2811569/jcv-podcast/pull/25) `19e3063630` | 擱置 | 否／0・1・2 | 舊 ep65-candidate-review 兩檔不存在；V3 tick 重試未 ack selection 是新契約，不把它冒作舊 accepted adoption 的 native 修復。 |
| [#26](https://github.com/qw2811569/jcv-podcast/pull/26) `5e5f82dcb3` | 擱置 | 否／0・0・34 | 34個 Friday operator 固定工具路徑全不在 release；synthetic/nativeAllowed:false 舊證不升格。保原交易門，不重建第二部署工具。 |
| [#27](https://github.com/qw2811569/jcv-podcast/pull/27) `b82328dcc8` | 擱置 | 否／0・4・5 | 舊 Friday policy/通知9檔中5檔缺；新供料／卡片收件不代 MISSED 結算與通知 native 原件，接 W06/W07。 |
| [#28](https://github.com/qw2811569/jcv-podcast/pull/28) `4a382a4177` | 擱置 | 否／0・48・237 | EP65 專CI舊整合；237路徑缺且 head非祖先。其已驗 CI 留歷史，不代本輪 tree，也不重合舊雙臂。 |
| [#29](https://github.com/qw2811569/jcv-podcast/pull/29) `ee1f967dab` | 擱置 | 否／1・88・3041 | 原生邊界舊大stack；Git完整枚舉3130檔（GitHub files API有3000上限），3041路徑缺。B3 native負件保留，與新V3部署分帳。 |
| [#31](https://github.com/qw2811569/jcv-podcast/pull/31) `5b0d8c236f` | 擱置 | 否／3・15・0 | 18路徑均存在但15個blob不同；FinMind guard 語意未逐hunk簽等價，不能關。既有受保護research pin仍由原owner按11/06期限維護，G10不改來源。 |
| [#32](https://github.com/qw2811569/jcv-podcast/pull/32) `f121923dbf` | 擱置 | 否／1・37・3241 | 舊研究／EP66與系統整合；Git完整枚舉3279檔，3241路徑缺。原CI未通過／未採source保原；EP66實物已交不能代整包接受。 |
| [#39](https://github.com/qw2811569/jcv-podcast/pull/39) `e1dee9d3a5` | 仍需要 | 否／0・5・3 | e1dee9d3 的 per-job scratch窄修未native裝驗；雙slot原驗收已回v0，P2 boot卡點、v2真job、C3及六原生樣本仍缺，見R27專表。 |
| [#43](https://github.com/qw2811569/jcv-podcast/pull/43) `89e9b1b98b` | 可關單 | 否／0・1・1 | 非祖先；逐核現行 Skill0.8.0路由＋method/delivery-contract 的 delivery.json 三個互異ID／數值r／same-r，已承接0.6.0 source契約。舊Notion由程式寫的責任依R074退出；關單不證app安裝／真四檔producer。 |
| [#46](https://github.com/qw2811569/jcv-podcast/pull/46) `80702b0a12` | 可關單 | 是／0・3・0 | head為release祖先；receive CLI/consumer已在，3檔後續均演進。#53／#77正式三原檔dryrun為傳輸補證，canonical採用及Notion仍另驗。 |
| [#47](https://github.com/qw2811569/jcv-podcast/pull/47) `5c9acf1e41` | 可關單 | 是／0・3・0 | head為release祖先；唯讀diagnostics已承接，3檔均有後續改版。當輪sourceVersion不能代Notion版本或完整可錄。 |
| [#48](https://github.com/qw2811569/jcv-podcast/pull/48) `cbee07dac2` | 可關單 | 是／0・0・2 | head為release祖先，但兩個程式Notion檔已被刪除；這是R074明定由Claude app寫節目頁後退休，非Notion新路徑到端已全驗。 |
| [#50](https://github.com/qw2811569/jcv-podcast/pull/50) `dba4c4230c` | 可關單 | 是／5・10・0 | head為release祖先，15檔中5個blob仍exact、10個已演進；adapter→tick／正式contract／units已沿#53/#77落地，原r3/r4回退保留。 |
| [#52](https://github.com/qw2811569/jcv-podcast/pull/52) `6bd3fee179` | 可關單 | 是／2・5・2 | head為release祖先；9檔中2個exact、5個演進、兩個舊references移除；Skill0.7已由0.8薄殼＋method取代，既有裁示未重問。安裝證據由R25。 |
| [#54](https://github.com/qw2811569/jcv-podcast/pull/54) `67bb1787f0` | 可關單 | 是／2・10・0 | head為release祖先；12檔中2個exact、10個演進，feed安裝有Codex70完成收據。自然slot／版本pin缺口仍R10/W03，關舊source票不結自然驗收。 |
| [#55](https://github.com/qw2811569/jcv-podcast/pull/55) `c02cfad89a` | 可關單 | 是／6・0・0 | head為release祖先，6檔blob全exact；scorecard-source schema／export／verify沿用。實際EP70開獎與週資料仍W05/W06。 |
| [#70](https://github.com/qw2811569/jcv-podcast/pull/70) `70a4a32afa` | 仍需要 | 否／0・0・8 | 8份稽核／策略與歷史修復設計均未入release；R18/R19由策略與歷史owner接，patch WITHHELD不當可套用修復。 |
| [#82](https://github.com/qw2811569/jcv-podcast/pull/82) `ade7dbe9bb` | 仍需要 | 否／0・0・27 | 27路徑未入release；研究skills包已交不代App安裝／env_check／PDF fallback，續R20/O04，由G8審。 **R20後續裁定：原Claude 2026-11-02(Mon)03:37 指定由 [#92](https://github.com/qw2811569/jcv-podcast/pull/92) 取代，勿merge #82；#92 另走exact-SHA覆核／CI，O04仍本人手動安裝。** |

## Claude 決定前的核對

可關單9支為 #7/#43/#46/#47/#48/#50/#52/#54/#55。#7是兩筆文件hunk的語意保留／加強，#43是契約被新method承接；另外7支head為release祖先，後續改動／刪除已明列。#48必須以「舊程式Notion writer退休」關單，不能寫成新Notion到端全驗。#54保留R10/W03自然feed義務，#55保留W05/W06開獎義務。

仍需3支為 #39（R27及O03）、#70（R18/R19）、#82（R20/O04）。擱置19支的整包不可直接merge；沒有新方案不重跑原cap用盡的票。#31既有FinMind pin仍按原owner與期限維護。

本票送審只新增文件；ACCEPT後僅merge本docs PR至release，不依此文件自動關任何舊PR。release若前進，Claude處理舊PR前先重讀head與diff；不得把本快照當成永久狀態。

```bash
gh api --paginate --slurp 'repos/qw2811569/jcv-podcast/pulls?state=open&per_page=100'
# 從API所讀base_sha/head_sha計算，不用今天可能已移動的base名稱：
git merge-base <base_sha> <head_sha>
git diff --name-only <merge_base> <head_sha>
git merge-base --is-ancestor <head_sha> <release_sha>
git ls-tree -r <release_sha>
git ls-tree -r <head_sha>
```

R23見[73項與P0/H2](podcast-legacy-73-v3-map-20261102.md)，R27見[雙slot前置](podcast-ci-slot-retry-preconditions-20261102.md)。本票未讀token、未改正式機／CI VM、未發Drive／Notion／IG。

G8僅追加上述R20後續裁定與JSON的 `r20_followup`；G10原快照分類、31支差異計數、73項原狀態與9項歷史已驗均未改寫。裁定原件：https://github.com/qw2811569/jcv-podcast/pull/92#issuecomment-6562875206 。
