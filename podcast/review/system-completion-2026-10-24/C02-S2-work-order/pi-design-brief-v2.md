# 原05a S2追加設計審 prompt（僅供root呼叫，controller未呼叫）

延續原thread `05a23126-0698-47a3-a147-e0cd01493812`，本次只設計審，不改source、不派Cloud/VM/CI/外部服務、不補policy/owner簽名。先讀`review-package-v2.json`所列fresh內容與原sealed設計/三counter/S1採用。root日後指定獨立review output目錄，不能改既有sealed evidence或本work-order原件。

最新accepted source e498已含C04 R4+S1/currentC06/C08；C14共享post-close-trigger.sh/.test仍等root採用freshbase，不以unaccepted R2/R3/109fe作dependency。原設計錯誤109fe edge已更正。舊FENCE01是歷史負件且S1已真關primitive，不重開舊source判斷；PIN01/02消費缺口仍需S2。真雙issuer原件已directHTTP200，不再說TPEx缺件。

請判四點，給ADOPT／ADOPT_WITH_MODIFICATIONS／REJECT與source-specific理由：

1. 兩真metadata案：TPEx published date-only、真freshretrieved10/24目前v2無法合法表示。新forward bundle-v3/reader分支與新publicationprecision是否最窄；oldv2/S1 strict不能改，不補TPEx時分/倒填retrieved。
2. 新calendar source profile/issuance-v4只作source+issuance contract，驗真正effective原v3policy lineage/authority，原economic/calendar_contract/raw/parser/issuance-v1-v3重播保；是否需額外明示source採用條件才可形成合法forward STOCK正常發行。請不要自行造policy/amendment/owner簽名，也不要只給AUTHORITY_REQUIRED refusal卻判fullDone。要求具體可實作相容門與正負例，若有真authority缺項精確指出權威/欄位而非猜。
3. 原24＋17追加existingproduction hunk（41檔上限）及新binding小件是否涵蓋真正writer與actualspawn，哪些可由wrapper保證而不需改、哪些必要尚漏。尤其MISSED/settlement/verdicts、Fridayrelease/publishedsnapshot/selectionfreeze、checkpointpromotion/revision、card/delivery、webfixedauthority/context/reservation/commit、actual runChild/author spawn。僅有helper/tests綠不關allconsumer。
4. 43fence rows逐正常caller＋雙OSprocessbounddrift的nextMutationStopped證，sourceleaf最後、同實體lock、不跨model/CLI/browser await；F26delivery每次client.call發送與save、F43newasyncrelease保legacyAPI；既有未消耗budget/晚階段已消耗不能rebuy、lateunbound不能破consumed凍結。請定最窄可靠契約、DoD命令與需要的sourcehunk，不要求fixture綠關正式nativeauthority。

逐一核e498 source pins、歷史23pin/ref、metadata原件、officialraw refs、C14 exactintersection；source reference只能當目前研究baseline，futuredispatch要重新pin。列C04/C06/C08/C14互斥範圍及尚待rootfreshbase gate。請輸出具名最小allowlist/hunks、caller trace、正負case、分層Done（source/localfixture vs native/formal）及阻塞；可以對本v2提出具體縮減/修改，不能改production或拿無coverage推bug。

本包沒有執行新tests/新profile，43rows是proof obligations，並非已完成coverage。S2 source作者將在root採設計後才一次真nativeCodexCloud。原Pi thread若nativefinal完成但MCP未退，只保存真原件/PID/start/session交root，勿盲重叫或殺別人。
