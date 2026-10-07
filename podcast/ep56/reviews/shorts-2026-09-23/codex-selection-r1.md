# EP55／EP56 短影音選段：Codex 獨立初選 R1

範圍：只讀 current 逐字稿、`transcript-timing.json`、自動候選、音檔 binding／edit receipt、規範與 EP54 前例；**沒有聽音檔**。本輪未讀 `.tmp/ep55-56-shorts/claude-*`，未改 `ep55/`、`ep56/`，未碰 Notion。

這是文字初選，不是最終 `shorts.json`、不是本機 render PASS，也不是已完成人工聽校或 9:16 成片。

## 共同判定

- `from_cue` 等欄位採 `transcript-timing.json.cues[].i` 的 **0-based index**。我對過 EP54：`ep54/shorts.json` 的 `from_cue: 5` 對應 `ep54/transcript-timing.json` 的 `i: 5`，不是 Markdown 行號，也不是 1-based SRT 序號。
- 我依 `shorts-policy.json` 以牆鐘 `to.end - from.start` 計算原窗，再扣整句 cuts；沒有把 cue `dur` 加總當作成品秒數。anchor 的剪後偏移與片尾距離也一併重算。
- EP55 是 `wed`，依 `episode-types.json` 禁 `formal_reveal`；下列兩支是 `白話教學`／`判準反差`，沒有做開獎型。EP56 是 `fri`，但我仍避開把未驗證的買賣方向剪成主題。
- 兩集都沒有 `recording-corrections.md`。這只代表 checker 沒有可讀的錯誤數字清單，**不代表 ASR 已正確**。
- EP55 沒有 `audience-brief.json`；EP56 有 current `audience-brief.json`，其核心是把法人、價格位置、週資料與下週驗證條件拆開，不能把四象限當買進排序。

## EP55（週三）

### #1 免費軟體也能賺錢嗎？

- `title`：免費軟體也能賺錢嗎？
- `type`：白話教學
- `from_cue`／`to_cue`：`240`／`282`
- `subject_cue`／`answer_cue`／`closing_cue`：`240`／`242`／`282`
- 牆鐘：`09:24.00–10:54.00`，原窗 `90.00s`；cuts `7.00s`；`final_seconds: 83.00`
- anchor 檢查：主角 `240` 在 `0.00s`；答案 `242` 在 `4.00s`；收尾 `282` 後 `0.00s`。
- cuts 預算：`272=2.00s`、`273=1.00s`、`274=1.00s`、`275=3.00s`，合計 `7.00s`。整句刪除 Obsidian 社團裡的前輩／`Sanby` 插話，不猜 ASR 字，也避免把斷裂的人名放進字幕。
- `evidence`：
  - `kind: financial`，`cue: 250`，`quote: "它難道就是不用生錢嗎?"`
  - `kind: mechanism`，`cue: 252`，`quote: "沒有,它解決的是企業的問題。"`
- `opening_card`：免費軟體也能賺錢嗎？
- `closing_card`：免費不等於沒有商業模式，企業問題才是付費理由。
- 理由與 ASR：不用前文也能從「開源／免費」立刻得到「仍可賺錢」的答案，接著用企業知識管理解釋付費機制；沒有保留疑似股名或疑似數字。`cue 274` 的 `Sanby` 已整句刪除，**不阻擋這個 R1 草稿**；正式 render 前仍須人工聽校。

### #2 獲利增加，股價也可能不動

- `title`：獲利增加，股價也可能不動
- `type`：判準反差
- `from_cue`／`to_cue`：`726`／`757`
- `subject_cue`／`answer_cue`／`closing_cue`：`726`／`729`／`756`
- 牆鐘：`25:20.00–26:28.00`，原窗與成品皆 `68.00s`；cuts `0s`；`final_seconds: 68.00`
- anchor 檢查：主角 `726` 在 `0.00s`；答案 `729` 在 `4.00s`；`closing_cue 756` 後只剩 `cue 757` 的 `1.00s`。
- cuts：無。特意不從自動候選的 `cue 723` 起，因為該起點的前 8 秒仍在問本益比，沒有把「答案」交給 `cue 729`；從 `726` 起，`answer_cue 729` 變成 `4.00s`。也避開前面的 `cue 721`「工資」疑似 ASR 字。
- `evidence`：
  - `kind: financial`，`cue: 726`，`quote: "獲利增加兩成,"`
  - `kind: price`，`cue: 729`，`quote: "那算出來的股價也是300塊,"`
- `opening_card`：獲利增加，股價也可能不動？
- `closing_card`：獲利成長，還要看市場願意給幾倍。
- 理由與 ASR：不靠個股名稱也能講完「獲利增加但本益比下降，股價可能不變」的估值判準；窗內的 `20%`、`25倍`、`300塊` 在 current 文字中相互對得上，沒有看見疑似股名或破損數字。**不阻擋 R1 草稿**，但數字未人工聽校，不能直接當發佈證據。

## EP56（週五）

### #1 營收漂亮，不代表高階變好

- `title`：營收漂亮，不代表高階變好
- `type`：判準反差
- `from_cue`／`to_cue`：`447`／`492`
- `subject_cue`／`answer_cue`／`closing_cue`：`447`／`448`／`492`
- 牆鐘：`17:21.46–18:53.02`，原窗 `91.56s`；cuts `20.00s`；`final_seconds: 71.56`
- anchor 檢查：主角 `447` 在 `0.00s`；答案 `448` 在 `2.40s`；收尾 `492` 後 `0.00s`。
- cuts 預算：整句刪 `465–475`，逐 cue 為 `465=2.00s`、`466=2.00s`、`467=2.00s`、`468=2.00s`、`469=2.00s`、`470=2.00s`、`471=2.00s`、`472=1.00s`、`473=1.00s`、`474=2.00s`、`475=2.00s`，合計 `20.00s`。這段是公司／產品組合清單，含 current `國劇` 等疑似 ASR 股名與一串數字；不猜正字，整段移除。`cue 465` 的懸空前導也一併刪掉，從 `cue 464` 接到 `cue 476`。
- `evidence`：
  - `kind: financial`，`cue: 448`，`quote: "大概是35%到40%"`
  - `kind: mechanism`，`cue: 464`，`quote: "它在營收的佔比跟毛利率的走向比較重要"`
- `opening_card`：營收漂亮，為什麼還要看高階產品？
- `closing_card`：合併營收之外，看高階產品占比與毛利率。
- 理由與 ASR：開頭先給被動元件本業毛利率，再把判準轉到「少看合併營收、看產品占比與毛利率」，不用保留個股清單也能自足。保留區仍有 `cue 459`「顧子三把尺嘛」疑似「估值三把尺」、`cue 461`「本意比」疑似「本益比」；兩者不是股名或數字，且沒有拿來當 evidence，**R1 不阻擋但正式字幕必須人工確認，不能自行改字**。若聽校確認語意不明，撤片而不是補猜。

### #2 本益比45倍，要賺多少才合理？

- `title`：本益比45倍，要賺多少才合理？
- `type`：白話教學
- `from_cue`／`to_cue`：`364`／`398`
- `subject_cue`／`answer_cue`／`closing_cue`：`364`／`366`／`398`
- 牆鐘：`14:07.18–15:45.46`，原窗 `98.28s`；cuts `30.60s`；`final_seconds: 67.68`
- anchor 檢查：主角 `364` 在 `0.00s`；答案 `366` 在剪後 `3.28s`；收尾 `398` 後 `0.00s`。
- cuts 預算：
  - `367=3.20s`，刪 current `近世紀每股大概賺75塊`，疑似 ASR 破損。
  - `375=4.28s`、`376=1.72s`、`377=3.68s`、`378=3.12s`、`379=1.68s`、`380=1.74s`，合計 `16.22s`；刪掉 `地步率`、`包價` 等未聽校詞彙與非必要展開。
  - `381=3.50s`、`382=1.92s`、`383=1.46s`，合計 `6.88s`；刪資料不清楚與疑似地名／場次的 current 句，不把「下禮拜二」帶進成片。
  - `389=4.30s`，刪 `3x3` 這個 current 數字寫法不明的句子。
  - 總 cuts `3.20+16.22+6.88+4.30=30.60s`。
- `evidence`：
  - `kind: financial`，`cue: 364`，`quote: "本益比大概是45.72倍"`
  - `kind: mechanism`，`cue: 384`，`quote: "我希望聽到就是不只是毛利率這個數字"`
- `opening_card`：本益比45倍，要賺多少才合理？
- `closing_card`：下一步不只看毛利率，也要看產品組合與伺服器占比。
- 理由與 ASR：從本益比與反推算式開始，剪掉破損詞、疑似地名與不明 `3x3`，仍保留「獲利要求、產品組合、伺服器占比」的判讀方法；沒有保留疑似股名。`45.72`、`44塊5`、`114塊3`、`66%`、`51%` 仍是未人工聽校的數字，current 內部沒有明顯矛盾，**R1 不阻擋但正式發佈前必須聽校**。

## JSON 草稿片段

下列是供後續整合用的 v3 草稿；`audio_edit_receipt` 只綁 current receipt，沒有宣稱 public MP3 或成片已驗。

```json
{
  "ep55": {
    "contract_version": "shorts-selection/v3",
    "episode": "ep55",
    "transcript_timing_sha256": "9f8acb1656c08d815903b695c2facdd520ad5192d1296a6c3bcbcd37ebb3be6d",
    "audio_edit_receipt": {
      "rel": "ep55/audio-edit-receipt.json",
      "sha256": "55bb73cdf9de980e6fc829d7251a9bb7efcd71286a11e357b98b399b45177516"
    },
    "clips": [
      {
        "n": 1,
        "title": "免費軟體也能賺錢嗎？",
        "type": "白話教學",
        "from_cue": 240,
        "to_cue": 282,
        "subject_cue": 240,
        "answer_cue": 242,
        "closing_cue": 282,
        "final_seconds": 83,
        "cuts": [
          {"cue": 272, "whole": true, "reason": "移除前輩／Sanby 疑似 ASR 插話"},
          {"cue": 273, "whole": true, "reason": "同上，避免保留斷裂前導"},
          {"cue": 274, "whole": true, "reason": "Sanby 疑似未解出的專有名詞，不猜"},
          {"cue": 275, "whole": true, "reason": "同段收束依賴已刪的前導"}
        ],
        "evidence": [
          {"kind": "financial", "cue": 250, "quote": "它難道就是不用生錢嗎?"},
          {"kind": "mechanism", "cue": 252, "quote": "沒有,它解決的是企業的問題。"}
        ],
        "opening_card": "免費軟體也能賺錢嗎？",
        "closing_card": "免費不等於沒有商業模式，企業問題才是付費理由。"
      },
      {
        "n": 2,
        "title": "獲利增加，股價也可能不動",
        "type": "判準反差",
        "from_cue": 726,
        "to_cue": 757,
        "subject_cue": 726,
        "answer_cue": 729,
        "closing_cue": 756,
        "final_seconds": 68,
        "cuts": [],
        "evidence": [
          {"kind": "financial", "cue": 726, "quote": "獲利增加兩成,"},
          {"kind": "price", "cue": 729, "quote": "那算出來的股價也是300塊,"}
        ],
        "opening_card": "獲利增加，股價也可能不動？",
        "closing_card": "獲利成長，還要看市場願意給幾倍。"
      }
    ]
  },
  "ep56": {
    "contract_version": "shorts-selection/v3",
    "episode": "ep56",
    "transcript_timing_sha256": "9e4a20d6493d9fe53e66e12650bf85c17ff5b76ee9d9fd103f76244ba54b0b7e",
    "audio_edit_receipt": {
      "rel": "ep56/audio-edit-receipt.json",
      "sha256": "aa78ba16d2b9313c181f751440e1561058af9d029e5858132ba6cf470e56cc04"
    },
    "clips": [
      {
        "n": 1,
        "title": "營收漂亮，不代表高階變好",
        "type": "判準反差",
        "from_cue": 447,
        "to_cue": 492,
        "subject_cue": 447,
        "answer_cue": 448,
        "closing_cue": 492,
        "final_seconds": 71.56,
        "cuts": [
          {"cue": 465, "whole": true, "reason": "刪除清單段落的懸空前導"},
          {"cue": 466, "whole": true, "reason": "current 股名疑似 ASR，整段不猜"},
          {"cue": 467, "whole": true, "reason": "同一公司簡報清單段"},
          {"cue": 468, "whole": true, "reason": "current 股名疑似 ASR，整段不猜"},
          {"cue": 469, "whole": true, "reason": "產品占比數字段落不進未聽校成片"},
          {"cue": 470, "whole": true, "reason": "產品占比數字段落不進未聽校成片"},
          {"cue": 471, "whole": true, "reason": "產品占比數字段落不進未聽校成片"},
          {"cue": 472, "whole": true, "reason": "產品占比數字段落不進未聽校成片"},
          {"cue": 473, "whole": true, "reason": "產品占比數字段落不進未聽校成片"},
          {"cue": 474, "whole": true, "reason": "產品占比數字段落不進未聽校成片"},
          {"cue": 475, "whole": true, "reason": "產品占比數字段落不進未聽校成片"}
        ],
        "evidence": [
          {"kind": "financial", "cue": 448, "quote": "大概是35%到40%"},
          {"kind": "mechanism", "cue": 464, "quote": "它在營收的佔比跟毛利率的走向比較重要"}
        ],
        "opening_card": "營收漂亮，為什麼還要看高階產品？",
        "closing_card": "合併營收之外，看高階產品占比與毛利率。"
      },
      {
        "n": 2,
        "title": "本益比45倍，要賺多少才合理？",
        "type": "白話教學",
        "from_cue": 364,
        "to_cue": 398,
        "subject_cue": 364,
        "answer_cue": 366,
        "closing_cue": 398,
        "final_seconds": 67.68,
        "cuts": [
          {"cue": 367, "whole": true, "reason": "近世紀疑似 ASR 破損，不猜"},
          {"cue": 375, "whole": true, "reason": "刪非必要的毛利率展開"},
          {"cue": 376, "whole": true, "reason": "地步率疑似 ASR，不猜"},
          {"cue": 377, "whole": true, "reason": "刪不確定的出貨量補充"},
          {"cue": 378, "whole": true, "reason": "刪中段展開以保留剪後預算"},
          {"cue": 379, "whole": true, "reason": "包價疑似 ASR，不猜"},
          {"cue": 380, "whole": true, "reason": "刪中段展開以保留剪後預算"},
          {"cue": 381, "whole": true, "reason": "資料不清楚的自我限定不進片"},
          {"cue": 382, "whole": true, "reason": "刪相對日期，避免片段過期"},
          {"cue": 383, "whole": true, "reason": "疑似場次／地名未聽校，不猜"},
          {"cue": 389, "whole": true, "reason": "3x3 數字寫法不明，不猜"}
        ],
        "evidence": [
          {"kind": "financial", "cue": 364, "quote": "本益比大概是45.72倍"},
          {"kind": "mechanism", "cue": 384, "quote": "我希望聽到就是不只是毛利率這個數字"}
        ],
        "opening_card": "本益比45倍，要賺多少才合理？",
        "closing_card": "下一步不只看毛利率，也要看產品組合與伺服器占比。"
      }
    ]
  }
}
```

## 兩個反駁題

### 1. EP55 上傳版 vs Firstory 版時間軸

Claude 說用上傳版作正式音檔時間軸成立，我的結論是：**對 local selection 成立，對 public Firstory 精確剪點尚未充分成立**。

- `ep55/audio-edit-receipt.json` 的 source／output 都是 `ep55/EP55.mp3`，SHA 相同，keep map 是 `[0, 1759.182109]`，所以 v3 能證明 local formal MP3 是 identity timeline。
- `ep55/EP55.mp3` 與 `ep55/published-audio/ep55-firstory.mp3` 的 ffprobe duration 都是 `1759.182109s`，但 bytes 是 `23,929,196` vs `28,148,138`，SHA 也不同；published 檔還有另一個 encoder tag。
- 同秒數不等於同一個 MP3 frame／encoder delay／sample boundary。故本輪可用上傳版計算候選 `final_seconds`，但不能把它升格成「Firstory public bytes 的剪點已驗」；若要宣稱公開版逐字精準，應對 published bytes 做 re-transcription 或留下可驗的 public identity receipt。

### 2. ASR exact evidence 的界線

exact quote 必須是 current transcript 的 substring，這是機械 gate 的文字條件，不是聽力正確收據。只要 ASR 疑點涉及股名、公司名、專有名詞、數字、單位或會改變財務判斷，就不能用「看起來應該是」修成字幕；沒有人工聽校時，應整句刪除或撤掉整支。`caption_overrides` 也不能拿來猜字，必須先有人工聽證據。

因此本輪：EP55 `Sanby` 整句刪除；EP56 刪掉含疑似股名／產品清單的 `465–475`、破損數字 `367`／`389`、疑似場次詞 `381–383`。EP56 #1 留下的「顧子三把尺／本意比」不是股名或數字，但仍標為正式字幕聽校風險，不自行修成「估值三把尺／本益比」。

## 本輪對 Claude 初判的反駁

1. 我不接受「自動候選本身就可進片」：EP55 候選 `723–755` 的題目雖有估值價值，但 `answer_cue` 若沿用起點，前 8 秒不如我改成 `726–757` 清楚；而且前面 `cue 721` 有「工資」疑似 ASR，不能無視。
2. 我不接受 EP56 直接採 `223–253`／`351–375` 這類含 `其養`、`雙紅`、`齊鴻`、`星星` 等 current ASR 股名的窗。沒有人工聽校時，這些不是「可以先猜正字」的 evidence；我改挑通用判讀窗，並用 whole-cue cuts 把可疑 identity／數字段移除。
3. 我部分反駁「上傳 MP3 就等同公開 Firstory 版」：它足以支撐本機正式音檔與 local timing，但同 duration、不同 bytes 不足以證明 public bytes 的 frame-level 剪點一致。

done: Codex R1 獨立初選與文字計時完成，EP55／EP56 各提出 2 支草稿。
changed files: `.tmp/ep55-56-shorts/codex-selection-r1.md`
risks: 未聽音檔；ASR 初稿仍可能有未顯眼的股名、專有名詞、數字或單位誤聽；EP55 無 audience brief；本輪未跑實際 `check-shorts.mjs`，因為不能寫 `ep55/shorts.json` 或 `ep56/shorts.json`。
next best step: 交叉讀取雙方 R1 原文後逐條 concede／refute；再由整合者聽校保留 cues、更新 exact evidence，寫入各集 `shorts.json`，最後跑 `check-shorts.mjs` 與 render gate。
我反駁 Claude 的地方：EP56 自動候選中的 ASR 股名／數字不能在未聽校下直接入片；EP55 上傳版與 Firstory 版雖同秒數，bytes／SHA 不同，不能宣稱 public frame-level 時間軸已被 local receipt 證明。
