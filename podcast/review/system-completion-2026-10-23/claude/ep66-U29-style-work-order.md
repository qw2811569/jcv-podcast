EP66 本人新指示 U29：去英文直譯／順口修訂。你是 Claude 原主筆，請用雲端完成本票。這是本人在已交 I2 後新增的獨立用語指示，不重開工程 integration3，不重設任何 formal r0→r1／usage／state，也不把舊審查當新正文簽核。你不是唯一工作者，只改下列 owned 交付；不碰其他人的 source/規範/Skill/C05/C08。
Repository qw2811569/jcv-podcast，來源 branch p3/system-completion-20261023，exact full Git base 4487b6f3322eea55220fef8165021943e3468c04。請核 Git base；雲端需自己的 claude 分支 commit/push 供 root 回收，禁止 merge main 或 formal/deploy。

本人原話（本對話目前唯一新證據，不宣稱讀到別的對話）：
「剛剛這個repo無預警斷線，繼續原本的作業外，我剛剛有在你別的對話說我討厭英文直譯過來的文案 像是新錢 ep66的稿子優化一下」

先完整讀 repo AGENTS/CLAUDE、podcast/cowork-workflow.md、editorial-method.md、EPISODE-PLAYBOOK.md、production-guideline.md、voice-profile-奎叔.md、audience-and-tone.md，及同 review editorial-direction.md、prior-debt.md、owner-confirmed-trades.md、ep66-I2-root-final-acceptance.json、目前 ep66 全部原件。現稿已由 root 接受內容供本人讀稿，非 system recording-ready。原 R0/R1/I2、31+16舊建議審與Pi的來源/文案反證全部保留；本票不用重新研究或另派 reviewer。

精確 ownership（前綴皆 podcast/review/ep66-recording-2026-10-23/）：
- ep66/broadcast-script.md、ep66/EP66-口播稿.txt：逐段讀全文，只修英文直譯、台灣聽眾不順的用語與過度抽象指代；保留段落順序、固定開場/收尾、研究結論、全部數字/期間/法說日期/公司/預測條件/持倉事實。不是生成新整稿，不加生活開場/語助詞/新研究/假訂單。
- ep66/candidate-review.md：原歷史章節逐字保留，僅追加 U29 當版四問自審、精確新正文SHA與改動定位；歷史I2自審引用舊稿不當 current。禁止只填表沒讀當版全文。
- ep66/recording-guide.md、ep66/title-and-description.md：只有存在相同公開文案問題才窄修，否則逐byte不變；全部內部未核來源狀態保留，不改數字或研究證據。
- 新 ep66/owner-style-result.json、ep66/owner-style-changes.md：列各個原句→新句/理由/行號、所有受改文件前後SHA/bytes，實際工具argv/stdout/stderr/exit，仍未驗與 owner adoption/recording/formal false。不要覆寫原author-result/repair-result/integration-I2-result/sources.json。
最多7檔，evidence總量≤1MiB；不另複製80來源包，不做巨大full diff artifact。

必修及檢查方向（不是叫你把root例句照抄）：
1 『先對上禮拜。新錢這邊』與『如果只有一筆新的錢』都自然說明手上可投入或尚未投入股市的資金。別機械一律換成『新增資金』，不要變法人資金新流入或本人有新資金/買賣的事實。
2 逐段找同類句，像『價值往整櫃這一層搬』『售後跟著變重』『拿總算力投資去乘電源廠的營收』『台上的東西講到多接近交貨日』，依本來想講的公司生意、成本與客戶交貨意思直接說清楚；保留推論/可能的程度，不增加新因果或勝負。
3 自然的金融術語、個人有取捨的口語與節目IP可保留；不把所有『錢』『關卡』『排前面』機械禁掉。既有R069不說錢變貴。不要把本次修辭限制逐條唸給聽眾。
4 語意事實全部守原稿：10/16→10/22四交易日、10/23颱風全天休市；10/26休市；FOMC美國27/28、台灣29清晨；WIN28 14:00、Delta29 15:00、LiteOn30下午；未定日緯創Q3不綁下週；800V/54V/100kW只電流因果不說電源限制消失；展示/元件資格/客戶交貨不同；80+開放競爭、低壓備援、量產成本反例在；不推show=訂單或整體毛利=800V貢獻。外資分歧不變成資金同一筆流去別處；順位/失效條件不變；EP64未公開5calls不補判中，actual缺仍缺；無MI_INDEX數據又補上市三倍句禁止。持倉最後短段『賣奇鋐、英業達，買南亞，緯創留著；10/21之後無新交易』逐字保留。
5 用既有 author-result formatter 的確切projection重產TXT，不能手改一份。根據實際全文在新增section重答四問並引用當版句子。可用既有style/lint/humanizer/repetition小檢查，原始stdout/exit照實；若尚未有新U29 program matcher，不能宣稱自動化已驗。不要full CI/npm install/ASR/audio/network/FinMind/新模型/Notion/VM；不新增鏡像測試或放寬門檻。
6 仍為manual內容供root讀稿，不代填本人採用/錄完/發布或正式gate。錄前/發布分開，不以圖卡或完整發布材料倒灌錄音blocker，也不宣稱system錄音gate通過。

完成請只commit/push owned files到你的真Claude分支，回報actual full commit/base/branch、逐句改動、原始驗證結果、新SHA與未驗；root將從真Git diff回收。不要要求不存在的Allow，不更新Artifact或Skill、不改其他包。

Before pins verified by root:
[
  {
    "path": "podcast/review/ep66-recording-2026-10-23/ep66/broadcast-script.md",
    "bytes": 10678,
    "sha256": "4831f963d979dedd0262b0f1fae8b1b7fc59d3c4f1c3fd5e1500745f905722e5"
  },
  {
    "path": "podcast/review/ep66-recording-2026-10-23/ep66/EP66-口播稿.txt",
    "bytes": 10205,
    "sha256": "2a10bc9adaf27e1888e7fe8989b0bcad5a661a3634db8c040498d525609104e1"
  },
  {
    "path": "podcast/review/ep66-recording-2026-10-23/ep66/candidate-review.md",
    "bytes": 20939,
    "sha256": "31ce95f7e1291da2140b5f5784ca0f92d5728f39eb080b601c431b3ffb4fd686"
  },
  {
    "path": "podcast/review/ep66-recording-2026-10-23/ep66/recording-guide.md",
    "bytes": 3415,
    "sha256": "2559c52e6a4b4e4bf1b1c8926c373f4c2956c4d7b66394ba01c1d5e807be8ead"
  },
  {
    "path": "podcast/review/ep66-recording-2026-10-23/ep66/title-and-description.md",
    "bytes": 5149,
    "sha256": "ad98df89e60194c0763b8f2140cd014dec63a70fa171c535d0f6eff17095c6bf"
  }
]
