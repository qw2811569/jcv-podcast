# EP66 U30–U35 唯一窄 R1：兩處 fidelity 修正

你是真 Claude 雲端主筆。root 已完整讀本次候選 TXT，採用新的同業／過往比較、瓶頸因果、產業與客戶影響；只剩下列兩處事實強度必修。這是**本次新U35文案票唯一R1**，不是另一份整稿、不開工程I3、不reset任何formal R0/R1/I2、attempt/usage/state。不得再開修稿輪或另派模型。

Repo qw2811569/jcv-podcast；唯一 exact base **8cc62bc4b60d0e2c32ff44ff7253e8012f34ddf0**，原真 branch **claude/ep66-chapter-two-revision-bjrbl7**，原真 session **session_018DWUkgNAd1d3y1xiuL16c1**。先 fetch 原 branch、核 full40，再於你的新 Claude 分支工作，不採default/root後續latest替換。原8cc全部保留；你不單獨在codebase，不還原他人改動。只在自己的雲端分支commit/push供root回收，不merge/部署。

## root全文審後兩個理由（明文）

**A：**「明年初開始在全球交付，這是目標，現在還沒有量產出貨」：primary只證early2027目標，不證當下全部未量產/未出貨；改為目標與實際交付待核，不作否定實績。

現句在MD57／TXT49，精確待改片語：
「第二，輝達講的是明年初開始在全球交付，這是目標，現在還沒有量產出貨。」
只改這一句的後半，使2027年初是公開目標、仍要看實際交到客戶手上的進度。保留同段preparedsite／六個月→最快十四天、非空地全案、到場仍需接水電網與驗收等文字；不能改成已量產、已出貨或反向補另一個未知事實。用自然台灣口語，不讓主持人說內部查找工序。

**B：**「可是代價也一起搬過來：要先備料、壓庫存，還得顧良率，保固跟售後也要自己負責」：整合前移可能增加備料/庫存/良率/保固售後風險，但未揭合約分攤，不能無條件斷言全由某廠自己負責；保留有生意深度的條件風險，責任由具體合約/公司資料再核。

現句在MD73／TXT65。只修該句的斷言程度：保留整合前移可能增加備料、庫存、良率、保固與售後責任的生意機制，說清楚誰負擔哪一段要看合約／分工或公司資料；不改為完全沒責任、不刪生意深度。前句「如果這條路走得通……可能更值錢」與後句「整櫃的單價高，營收先出來，毛利不一定跟著出來」逐字保留。

## ownership與7檔同類搜尋

前綴 `podcast/review/ep66-recording-2026-10-23/ep66/`。

- 必改：`broadcast-script.md` 僅A／B兩句；`EP66-口播稿.txt`用既有formatter從MD重產，非手改。其他正文逐字不變，原數字／title／排序／固定開收尾／持倉／日曆／U29全部不改。
- `candidate-review.md` 原49,221 bytes前綴逐byte保留，只追加本票R1兩理由、修正位置、新MD/TXT/source/title SHA及**最後全稿通讀後的四問**。第12節是8cc舊版，舊B片語在第289行被自審引用；明確指出已被本R1取代，不能讓歷史自審繼續冒成current。不要覆寫舊四問／失敗紀錄或替root宣告採用。
- 先完整搜尋上述MD／TXT／review與 `title-and-description.md`、`recording-guide.md`、`sources.json`、`U30-prior-calls-internal-draft.md` 共7候選產品，辨識A／B同類無條件斷言。controller窄搜目前只見MD/TXT兩句與review289的B舊引言；其他正確的「未載明量產／不要說已量產」不是A的否定實績。
- title及U30內部草段**原樣**。guide／sources只有同一A／B過度斷言確實存在才窄同步，不為更新索引而改歷史來源；不新增研究、數據或故事。
- 新R1原件只能放 `podcast/review/system-completion-2026-10-23/claude/ep66-U30-U35-receipts/R1/native/`，合計≤128KiB。保留實際工具argv/cwd/stdout/stderr/exit、前後pins、exact2sentence diff、完整通讀與未完。`R1/controller/`給controller收據，你不要寫。
- 原8cc所有71份native收據、原result.md/json、原scope-diff.patch、任何舊checks全部逐byte保留；不得覆寫首次lint失敗或舊自審。本票不改code／canonical／Skill／rulings／C08／runtime／registry／source-freeze／正式EP66／已錄發布EP64/65。

## 真驗證與完成線

1. 核exactbase與下方7產品before pins。原author-result.json中的formatter、parser來源在8cc未變；先重現8cc MD→8cc TXT（13,176B／SHA356557344c97d2d17de2d062a9ef2078711641e26dd8a5da891a2b027e99f314），再重產新TXT並byte compare。
2. 兩份正文diff只A／B兩句，其他字、段落與數字／條件原樣。review只追加，必要同點metadata才改。原71receipts沒有變更，scope外0source。
3. 各一次真小檢查：在repo/podcast跑check-cowork-style（MD＋TXT）、lint-deliverable兩正文各一次、check-humanizer（MD＋TXT）、check-script-repetition只MD一檔；記真argv/cwd/stdout/stderr/exit，包括首次失敗。title未變不重跑已知免責finding，不改checker。
4. 修完後實讀整集TXT全文、對最終SHA重做四問promise／sequence／listener／delivery，引用新當版真句；舊四問不能套用。保留三U30namedgap：U30_PUBLIC_MOTHER_UNVERIFIED／U30_Q2_Q3_TAIEX_TOTAL_RETURN_MISSING／U30_FORMAL_WINDOW_SETTLEMENT_MISSING。五檔不判命中／失準，不拿PNG當公開母體，不塞內部草段進口播。
5. candidate僅供root驗收，owner_adopted/recorded/published/formal/system_recording_ready=false。不把機械PASS當內容／錄音／正式通過。
6. 交真正新branch/fullcommit、exactbase與完整Git diff；root回收後決定是否採用。只有這一次窄R1，不能自行再開一輪。

不取料／IG／新API／FinMind／ASR／影音／新模型或agent／Notion／Artifact／VM／fullCI／install；不做U33原因調查，不新增事實故事、不改投資順位或法說承諾。沿8cc已有primary及Pi，root理由是本次兩句改動的唯一新增指示。

## 7候選產品before pins（8cc Git blobs）

```json
[
  {
    "path": "podcast/review/ep66-recording-2026-10-23/ep66/broadcast-script.md",
    "bytes": 13649,
    "sha256": "069cf5a15da2c56ffbedec871a3f941d81441f610d80e8db2e93dabcb0994597"
  },
  {
    "path": "podcast/review/ep66-recording-2026-10-23/ep66/EP66-口播稿.txt",
    "bytes": 13176,
    "sha256": "356557344c97d2d17de2d062a9ef2078711641e26dd8a5da891a2b027e99f314"
  },
  {
    "path": "podcast/review/ep66-recording-2026-10-23/ep66/candidate-review.md",
    "bytes": 49221,
    "sha256": "97207bd983463f0b5b525ed23a43c6365f4898ac530347027628e4d4fb08b63e"
  },
  {
    "path": "podcast/review/ep66-recording-2026-10-23/ep66/title-and-description.md",
    "bytes": 5884,
    "sha256": "fccb54a30497af8f93ceb1db228e8e2528e198f399a6fe3b8d1764472638d9cc"
  },
  {
    "path": "podcast/review/ep66-recording-2026-10-23/ep66/recording-guide.md",
    "bytes": 5683,
    "sha256": "5e4c6cc512a9c093357b8af045f780f0a148a21ad19463aea2d641d3b36ecff6"
  },
  {
    "path": "podcast/review/ep66-recording-2026-10-23/ep66/sources.json",
    "bytes": 24428,
    "sha256": "e11db2bf41dd9bc95108c301704aeb20a660c30e6bdaf8148cd1bbd528f98d6c"
  },
  {
    "path": "podcast/review/ep66-recording-2026-10-23/ep66/U30-prior-calls-internal-draft.md",
    "bytes": 5317,
    "sha256": "346a1a59dfa14119c8d9751b198afe3b95876b4e590be4dbb2cc1856c6d1fdcb"
  }
]
```
