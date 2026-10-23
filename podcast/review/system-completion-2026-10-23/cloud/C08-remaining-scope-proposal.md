# C08 B1／B3 剩餘修法與合法接續範圍

狀態：`DESIGN_ONLY / NOT_DISPATCHED`。這是交接要求 root 先具體化的最小修法；不是第二 R1、I3、source 接受或原額度重置。原唯一 R1 的 REJECT、G2 兩個反例及全部原件保留。EP66 人工稿已交，本文件不增加其錄音前置。

## 已讀回的基線

- 整合 HEAD／origin branch：`34c799141242a602013304c9fba74131fb8b0577`，`p3/system-completion-20261023`。
- 工作樹保留 rejected C08 六檔與 C14 三檔 WIP；不得整樹 restore／stage。新修法若獲准，只能從真 Claude R1 candidate `d91390529862a7a1cafe893c1c977aa6738c46d0` 的既有六檔出發，由 controller 另封 exact pins。
- 已交 TXT：14155 bytes，SHA256 `643cd4d51b90a8ba8255be5496b8f4b8fab00a69210915f8a0c13416e3460a14`，不重做。
- 原失敗證據：`C08-U27-web-normal-R1/pi-r1-review/report.md`、`G2.stdout`、`witnesses.json`。本提案沒有重跑 G1／G2。

## B1：固定程式選定的額度位置，移除 binding 的選址權

目前 `resolveLineageAuthority` 信任 caller 可改的 `authority_root`，binding 與 anchor 互算 SHA 只能證明自洽。最小方向是由程式根據 **physical podcast root** 決定唯一持久 authority 位置，所有出口均驗該位置；`approved_by` 只作稽核文字，不作授權。

待獨立設計檢視的具體位置算法：先 realpath podcast root；以其所屬 repo 的上一層為 state base，使用固定 `.jcv-podcast-state/web-normal-authorities/<sha256(physical podcast root)>`。不得從 output root、request/session/packet/content、binding JSON、環境變數或 caller option 改選。安裝目錄／本集 packet 重建不能新開額度；同一 physical root 必須始終落在同一路徑。若原來源不在通常 repo/podcast 結構，應回具名未 provision，而非猜目錄。

provision 為 controller 的一次受控設定，與 staging API 分離：先核 physical root／repo identity、受保護路徑與舊 authority；僅可初建或精確重讀相同綁定。已用 subject 不准改 root、搬遷或重置；缺原 authority／既有綁定矛盾時 fail closed 並保留原件。staging、readback、plan 均不得呼叫 provision 自修；未設定保持具名 WAITING。不是 OS 身分隔離承諾；任意刪改 host state 不在 staging API 的授權面內，恢復不得憑空重建已用 counter。

本方向需先確認 repo identity 與固定位置驗證能只落在既有 helper；若必須新增 provision CLI，先在同一具體工單明列第三檔，不偷擴四個 readonly source。不得把可任選 config path 或換一份自述 JSON 當可信根。

## B3：從 immutable raw3 重建衍生件後逐 byte 對照

`validateLineage` 在任何 NOOP／readback／plan／新 r1 之前，對每個已完成 revision：

1. 驗 immutable raw3 及 reservation 的 exact SHA／bytes。
2. 用該 reservation 綁定的來源研究原件與 raw script/title，重用 `completeSelfReview`，從 raw `candidate-review.md` 的唯一 fence 取作者四問、anchor、lessons、時間、blocking_findings 與 fence 外散文；只准原契約 metadata 補全。
3. 重用原 `mergeReviewMarkdown` 的同一流程重建 expected merged／envelope，再比對所有衍生 bytes。不能只相信 caller 更新後的 receipt hash。
4. 來源已不可驗或衍生件不等時，保留 foreign bytes、authority 與既有額度並回具名拒絕；不得先寫 NOOP journal、承認 LINEAGE_READ 或提交 r1。

研究來源的取得須綁 reservation 當時 packet／source receipts，不能把現在新版 research 代舊版，也不能讓 readback 另接可注入 checker。若現有保存資訊不夠，先回具體 dependency，不補造原件。

## 允許範圍、驗收及回退

預期一位真 Cloud 實作者只改 `podcast/tools/lib/podcast-web-session.mjs`／`.test.mjs`；四個原 readonly 檔、全部舊反例、raw3、source freeze、guard／nonce／交易／EP65事實不動。root 負責基底／pins／Git 與採用；Pi 僅對新凍結 source 作一次獨立覆核。這裡未派送任何實作或覆核票。

最低驗收沿原剩餘工單：B1 同 physical root、r0/r1 用盡後換自述 binding＋anchor＋authority，須在新 reservation 前拒絕；另一個合法 provision 的 subject 首次 r0 必須仍可用。B3 d22／d24 兩種 foreign 自審＋receipt 重 hash，於 retry／r1／readback／plan 四出口全部拒絕；pristine 舊版仍能同版讀回，metadata 補全不改作者答案。保留 B2 exact-parent、B4 真 producer-shaped local synthetic、跨 process 唯一 reservation、SIGKILL 續接及 guards。不得以全禁用換綠。

若合法接續票仍失敗，保留負回執及候選即止；不自動開再修輪。即使 source 接受，也只解相應 source blocker；D1–D3、canonical、C14 四 required 同樹 CI、staging／手機／正式部署與自然交付仍各自待驗。

## 真正需要的裁示

原包明文「唯一 R1／I1／I2 已用完，不開第二 R1／I3」。一般接續施工授權不能被用來偷偷重置此上限。root 會先完成本設計的可審性與相依確認，再請本人只裁定：是否給 B1／B3 一張額外、一次實作＋一次獨立覆核、零自動補修的窄票。未獲裁示前，不改／重驗這兩檔，也不啟動 C14 final freeze；其他獨立的原施工繼續。
