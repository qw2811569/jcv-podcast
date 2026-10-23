# C14：C06 接受後最小 closure delta

狀態：READONLY_DELTA_PROPOSAL_NOT_APPLIED。C06 已由 root ACCEPT_NARROW 並採入 integration：接受 receipt :4–6、:125–142 為14 pins／10變更、main未採、author/test未採、C04未採。本票信任原 C14 preflight，沒有重掃507 rows／全部 import closure，也未重跑 tests。

## 新 helper 與真 inbound

prepare-prior-debt.mjs（18,757B；47b6779bc97176fc6bfc6c5df4f12d55757e23850de5101778e46b6d3b6e8bf6）只有 :8 一個 local literal import：lib/previous-friday.mjs；:3–6 是 node builtins。previous-friday 已在 Friday CODE :136 及既有 VM row，保留原 pin，不加另一份 dependency。

限定本次接受 source 集合的真 inbound：builder :41/:1023/:2212、authorContext :4/:226/:282、Friday fixed-units :13/:91。handoff :239/:240 在 builder :263 前建立 producer step/ref，:302–304 真 dispatcher 執行；不是虛構 CLI flag。checker :252 傳 bound ref/null 重算。delivery :10/:20 沿原 handoff/fixed-units consumers，root接受 receipt :176–219 已驗真 caller／issues；本票未重跑。

## C06 專屬最小變更（本票未套）

VM manifest：新增 helper 一行，更新下列六個既有 production rows 至 root接受 SHA。完整 old/new SHA 在 delta.json，未讀取全表source。

| VM row | path | accepted bytes | target SHA256 prefix |
|---|---|---:|---|
| update | podcast/tools/build-cowork-brief.mjs | 155788 | 375b69c9e614f6ce… |
| update | podcast/tools/check-cowork-brief.mjs | 13566 | 0b8a7ecbdbc03053… |
| update | podcast/tools/lib/friday-fixed-units.mjs | 15854 | 629f08bb17ebf149… |
| update | podcast/tools/lib/podcast-author-context.mjs | 14918 | e7b97b90a8e60096… |
| add | podcast/tools/prepare-prior-debt.mjs | 18757 | 47b6779bc97176fc… |
| update | podcast/tools/run-cowork-handoff.mjs | 23694 | c45cbc147a894869… |
| update | podcast/tools/run-podcast-delivery-job.mjs | 84755 | d5ea234aaa6e6c79… |

Friday CODE 只新增 tools/prepare-prior-debt.mjs 一次；ENTRYPOINTS 完全不加。builder、checker、fixed-units 原有 CODE 已覆；context、handoff、delivery 是既有 VM modules，本次沒有把它們塞入 Friday literal inventory 的新理由。helper 的 previous-friday dependency 已覆。

package.json:scripts.test:ci 僅加以下三個接受 tests 各一次（目前各0次），不改既有 whole-file isolated router：

- podcast/tools/prepare-prior-debt.test.mjs
- podcast/tools/lib/prior-debt-context.test.mjs
- podcast/tools/lib/friday-fixed-units.test.mjs

其餘 builder/checker/handoff/delivery tests 保留原 required suite 入口。package.json 及 friday-runtime-resources.mjs 自己已有 VM rows：待 C14／C08 最終 selector/CODE bytes 定案後才更新它們的 SHA；現在不捏造 post-patch hash。不因 C06 再改 workflow。原 C02/C03/C07 三個新增helper與其他既有accepted pin差額，引用 C14-closure-preflight-20261023/REPORT.md :13–17、:25–33，不重驗、不將本票當全closure完成。

C04全部排除：不加入 event-runtime-scope／event tests／candidate consumer hunks。C08仍條件式：不採或啟用 web／shared-freeze，不加其pins/tests；C06接受不連帶接受 author/test WIP。main依C06接受receipt :139–141保留。SOURCE28／native36／Permit與45/50不動。

## source CI 與 native 的精確 gating

原 B3/R2 root decision 實存 main：podcast/review/construction-execution-2026-10-21/r2-internal-20261021/root-acceptance-final.json :5–7 保留 wholeB3 REJECT／nativeAllowed=false／formal=false；:208–216 保存 nextManagerMutationStopped=false；:227–229 記該候選未M2／未新CI／未部署。這不被本票或C06窄接受改寫。

後續 source gate：r2-b1b2-20261022/CI-folded-source-root-acceptance.json :37–42 同時記 prior consumer rejected、newCompleteSameTreeCIRequired=true、nativeAccepted=false、formal=false，故不能把舊RED推成永遠禁止 source CI。原計畫 docs/superpowers/plans/2026-10-23-podcast-desktop-completion.md 的當前相關行為 34, 215, 216, 220：獨立線繼續、全部必要CI、另驗B3 native、各層分列。

C14-final-freeze-procedure.json :266–273 先精確接受或明示排除，conditional/rejected code不得暗入pins；:277–295 關accepted closure並固定H/T；:299–306 四jobs同source H及actual M/U；:310–329 先核archive A/V，再唯一export/readback。其md :54–62明列順序，:60將source export／CI／native/system／recording/release分判。這是條件式 source-only 程序，文件本身 :3 仍是準備稿，沒有本票CI成功或final freeze。

C04-root-decision :166–173 為0 further fixes、source未採／C14 inclusion未解鎖。C06 root receipt :252–255仍記 final CI待驗、C08 pending、formal=false。C04排除後仍保留功能缺口；C08尚未定案、C14差額未套，現在不冒已解鎖或系統完工。

## root 必要下一步

1. 沿既有 C14 工作採用這個窄 closure recipe，保護既有preimages；其他已接受差額引用原preflight，勿盲重pin507。
2. 定案 C08 exact source／排除與最終 author 身分，保持 C04 排除，再固定 package／CODE 的最終 VM hashes。
3. accepted source/dependencies與pins/selectors定案後，才沿既有H/T→同樹四required CI→核A/V→一次全Git export/readback；M2／native／staging／formal仍走原gates。

本票只新增本目錄report與machine JSON。沒有產品、manifest、package、workflow、source/test修改，沒有tests／network／Pi／Cloud／Git或新掃描。
