# 互審交換與同版簽收紀錄

2026-10-09；範圍為設計，未實作、未部署、未做自然排程驗收。Pi／Claude Code／Codex三方參與；Pi與Codex為同模型側，不稱三獨立模型。

## 最終結果

**第八輪三方對同一份SPEC均ACCEPT，BLOCKERS=0、P2=0。** 只完成規格互審，不能稱已部署、完美或新增帳單零元已驗。

最終SPEC_SHA256：`cf856843ca95668e68ee3432ab176dd0974db94686a46ec22d4b6c431a8eabb2`。

| 方 | 同版判定原件 | VERDICT | BLOCKERS | P2 |
|---|---|---|---|---|
| Pi | `r8/pi-review.md` | ACCEPT | 0 | 0 |
| Claude Code | `r8/claude-review.md`／原始`claude-output.json` | ACCEPT | 0 | 0 |
| Codex | `r8/codex-review.md`／`codex-run.log` | ACCEPT | 0 | 0 |

主責只將CLI正文提取，沒有代改兩方原件。`SPEC.md`與`r8/spec-input.md`原始bytes相同；同版與文件hash驗證記`mutual-evidence-manifest.json`。本目錄舊`evidence-manifest.json`保留第一輪當時快照，不拿其舊SPEC SHA驗新稿。

## 交換過程

1. 第一輪：兩方獨立調查，Pi整合成初版SPEC。這輪沒有最終SPEC共同簽收。
2. 第二輪：兩方讀初版及彼此第一輪原件，回應Pi八項反證；**兩方皆REVISE**。各自指出會覆寫選定實錄、T−1撞上immutable freeze等P0，並撤回部分第一輪提案。原件在`r2/`，主責另留`r2/pi-review.md`。
3. Pi修訂：更改雙線state／圖／R08相依，新增§12明確契約，不把source問題推成本人前提。
4. 第三輪：兩方讀修訂版、彼此第二輪原件與Pi回應，同SHA複審；Claude／Codex皆ACCEPT，但Pi自審仍REVISE，補receipt path轉接、ASR來源防覆寫。Claude另指出timeout與sidecar／voice勘誤。
5. 第四輪：Claude ACCEPT；Codex REVISE，指出新job的audio／public source尚未接到builder bounded input。Pi前一版接受不外推新稿，接受此反證繼續修。
6. 第五輪：補job builder輸入、effective correction snapshot、exact selection journal及provenance drift負例；Codex ACCEPT，Claude REVISE，指出root舊讀者失去source metadata會把廣告納進詞庫。
7. 第六輪：補第六件root metadata首次copy、newjob prefix及core／consumer bootstrap分離；兩方ACCEPT，但Claude留bare CLI、pending／repair、voice全歷史重跑三項P2。
8. 第七輪：補producer stamp、pinned cutover集數、live pending例外及歷史來源缺件保守排除。兩方ACCEPT，但Claude實查ep52等沒有transcript receipt，仍留一項P2；Codex原以public binding已解的判斷在下一輪撤回。
9. 第八輪：加入真實public episode／metadata SHA inventory釘住設定及md引用保守標記；兩方互讀第七輪原件，實查案例後同版ACCEPT且P2=0。Pi同版亦ACCEPT；到此才結規格互審。

## 凍結對象

| 輪次 | 審閱對象 | SHA256 |
|---|---|---|
| R2 | `r2/spec-input.md` | `c5a388c1e47c83dcc2e786561d3ae4faf1c7452663b41d769b37f2f3d6b9a223` |
| R3 | `r3/spec-input.md` | `cc12deab34c9f3ac8a08698558f1dfba519fc889e13bb20faa6c93033eb484f4` |
| R4 | `r4/spec-input.md` | `281222a6c984607c3ceffd5d24a9b436f96632c7194da5c0771594a8f22b49ef` |
| R5 | `r5/spec-input.md` | `5b86189aeeb4abe5f46a3b6209c7a2f9cfbbf2f8caed31ce7a739f9da835b8cb` |
| R6 | `r6/spec-input.md` | `f2825531381e697402ff7e6062d6c3f8eedbf749b7d2d7c61e28490110e38b5b` |
| R7 | `r7/spec-input.md` | `2e33523da24dec3250527d170c955a98d63110d07b102ed4df0f410f3033cc7f` |
| R8 | `r8/spec-input.md` | `cf856843ca95668e68ee3432ab176dd0974db94686a46ec22d4b6c431a8eabb2` |

原件不隨SPEC修文變動。兩方輸出實算subject hash；有修文必須新一輪同版確認，不能對舊稿ACCEPT外推新稿。R3/R4修文後均重新送兩方，沒有把兩方接受或單方接受偷換成全體簽字。

每一個後續修文也均再送兩方，未用「只是勘誤」略過同版確認。這不是8次獨立票數累加，而是同一方案經交換與反證逐版收斂；最終只以R8同版判定結案。

## 第二輪異議處理與取捨

| Claude／Codex項目 | 修订位置 | Pi回應 |
|---|---|---|
| P0-A／P0-02：builder覆寫、版本身份、封閉v1 | §12.1 | 接受；採bounded候選＋首次exclusive install，已選定root不動。不同版rebind另案；不採新增root命名以避免擴大consumer變動。run證據用sidecar，機器不傳人工review-evidence。 |
| P0-B／P0-03：T−1與immutable brief/freeze不相容 | §12.2 | 接受；preparation獨立，只記方法hash，當日才freeze。準備包不能產當日市場claim或可錄签字。 |
| P1-C：ready卻等窗口 | §12.2 | 接受；ready-driven下一tick派工，總budget含preparation，不擴模型上界。 |
| Claude反對首波event revision／Codex要求受控pair採用 | §12.2、§8 | 接受首波不提早升格、修訂放完整R04；反駁「禁止早升格已解全部」，當日写稿後改事件仍需真正transaction／freeze重綁。 |
| P1-D／P1-01：Notion擋研究 | §3、§5、§12.1 | 接受；研究與公開各自狀態，選定可供下集，未授權閱讀版不送。 |
| P1-E／P1-05：cutover混成完整完成 | §8、§12.5 | 接受；首波只常駐與錄後來源，R08需R04/R05/R06及可用input入口。 |
| P1-F／P1-06：持倉回覆與owner無承接 | §12.4 | 接受；優先bounded operational入口，驗本人確實能用；不行要補adapter。首波Code轉錄算人工介入，不宣稱無聊天；通知送出不等於ACK。 |
| P1-G／P0-04：額外付費unknown仍可能spawn | §12.3 | 接受；每次有效policy receipt，unknown零spawn；本輪互審未有該防護，不假稱零帳單已證。 |
| P1-H／Pi參數與架構混淆 | §10、§12 | 接受架構問題必須解，時刻設定可待配置；不以「本人未選08:00」掩蓋runner、版本與回覆入口未實作。對話先交可讀方案。 |

## 原件與驗證界線

每輪保留brief、Claude CLI JSON／stderr、提取正文、Codex最後輸出／redacted log；不改兩方result冒稱同意。MCP使用按每方真實工具記錄，project=`podcast-runtime-review`，generation=`2026-10-07T14:05:35Z`，fast排除188檔；author/delivery/brief changed已fallback source。不是全repo完整負向證明。

最終結案要求：三方對同一SPEC_SHA256沒有未解P0/P1、工單／producer-consumer／recovery／驗收路徑明確。實作、staging、正式讀回與自然排程仍為獨立待辦；本人需確認部署／deadline／操作端／計費設定，不把這些寫成已授權。

Claude R8另有實作提醒（不列P2）：正常公開來源排除與metadata缺／drift異常要分reason／通知分類，不能每週把正常EXCLUDED誤報工程故障。納入R03/R06測試與通知驗收，不更改已簽SPEC bytes。
