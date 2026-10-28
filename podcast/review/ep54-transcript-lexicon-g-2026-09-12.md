# EP54 逐字稿與詞庫 G 區接線｜2026-09-12(Sat)

## 狀態

EP54 正式音檔已由本人確認上傳，來源為 `ep54/韭菜54.mp3`，ffprobe 全長 1511.882358 秒。帶時間碼 ASR 逐字稿與完整四段比對已完成，EP55 自動選集實驗已選中 EP54，不再退回 EP53；人工音聽疑點另列，未宣稱逐字校完。

G 區原始裁示核對、目前來源重建、research 白名單共用入口已完成本機驗證。外部 Claude 審查被權限審查拒絕，未改用其他路徑繞過；本輪獨立複核是 Codex 本機 agent，不能宣稱 Claude 已互審。未改排程或宣稱自然排程完成。

## 2｜G 區版本與規範衝突

收到 Cowork 的版本確實為 10886 bytes／`91445a2470f555602845dc530b2f1c00fde79e35ce7c4a8fb7cdcac3d0b5f021`。歷史 B+C 證據及報告已標註「開工時 SHA」，保留 6287 bytes／7151… 的歷史收據；不倒填成新版。

核對原始 `review/ep53-full-replay-20260910/review.md` §13.13、§13.18 後，修正這些摘要加碼：

- #1 刪研究自保旁白，仍交代影響判斷的日期、口徑、確認狀態與失效条件。
- #8 先數據再判斷，取消摘要自行加上的固定「下週驗證點」三段式。
- #11 保留價格隱含歸母淨利反推；移除「淨利金額直接對毛利率」的不同單位比較。市值反推不必另要求股數；股價換總額才另核股數。
- #20 274 億取整應是「約270億／270多億」，不能稱四捨五入卻寫快280億。
- #22 不硬湊每集三詞；候選先在當集 review，不改已綁 SHA。錄後保留或跳過不自動升為 B/C 歸屬。
- #24 候選及採用狀態留 review，正文只用本人採用的定調。#18 科普展開與整稿時間預算分開，沒有自行取消整集規格。
- #31 精確採最近一集「逐字稿及可比稿件都有」的實錄，不要求N−1、不機械複製開場。
- G6 以最新本人原始裁示定口吻及節目取捨；摘要不擴大授權，也不覆蓋資料誠實、SHA、歸屬與寫入責任。操作補充不冒充本人原話。
- production-guideline 的「寫稿時順手標短影音」與本人 #19 直接衝突，已改由 Code 依音檔後製。

workflow 與 brief 的 research／writing 讀序均明指 G 區及效力邊界；附新增測試避免又只讀詞彙。

## 3｜research 允許清單

工單的風險描述來自過時註解，執行碼當時已共用，沒有再造一層：

```text
$ grep -n researchVoiceRoleLeaks tools/build-cowork-brief.mjs tools/check-cowork-brief.mjs
tools/build-cowork-brief.mjs:1112:export function researchVoiceRoleLeaks(roles, contract) {
tools/build-cowork-brief.mjs:1685:    const leakedVoiceRoles = researchVoiceRoleLeaks(roles, contract)
tools/check-cowork-brief.mjs:17:  researchVoiceRoleLeaks,
tools/check-cowork-brief.mjs:248:    const leaked = researchVoiceRoleLeaks(
```

已修過時註解；checker 的 writing 必填角色是另一契約，保留。正反例實際跑 builder→checker，未授權 voice role 仍被拒絕。

## 真重建 receipt（現行 G 區）

市場／registry 為隔離 fixture；兩份口吻來源是本機現行原件 byte-copy，經真 builder、寫入、讀回及 checker。這證明接線，不是正式 EP55 行情或已發生的 Scheduled。

| slot/phase | required inputs | brief bytes | brief SHA-256 | checker |
|---|---:|---:|---|---|
| wed/research | 46 | 35659 | `8929d2b1587dce865d86e03d9ea532f00198b376a9e7c52042b601616f468b54` | true |
| wed/writing | 47 | 28154 | `b2b722cd9b9444606b57fab11fd7af6c4e1a735282b653a0ab81cc2f6898c204` | true |
| fri/research | 39 | 25737 | `5395ad3942223a67fc243390b5817a13517a0bfe6f9c333ae2b76ab87308cca0` | true |
| fri/writing | 42 | 25092 | `5c844d4672244d9d5bfc265d88ad72ee38f1424134bc4f3b8dec47f4e280b3fa` | true |

四份 required_inputs 都包含詞庫 12249 bytes／`1a89feaa0425f466a2fb916749c8b2522c4bf1ed21e92b7b56f5c7409339a594` 與回看規範 5068 bytes／`8e0832b142553c649e79b26223574fa0a4c9772450a9510e25f42d73c9d47f53`。完整 receipt 見 [機器證據](ep54-transcript-lexicon-g-evidence-2026-09-12.json)。

```text
$ BINDING_RECEIPT_OUT=/Users/chenkuichen/app/test/.tmp/ep54-transcript-lexicon-g-20260912/binding-rebuild-receipt.json node --test --test-name-pattern='EP55 口吻讀序分 phase|research 的 voice role|checker 與 builder|隔離 rebuild' tools/build-cowork-brief.test.mjs
BINDING_REBUILD_PASS wed/research ep55 required_inputs=46 voice_inputs=2 checker_ok=true
BINDING_REBUILD_PASS wed/writing ep55 required_inputs=47 voice_inputs=2 checker_ok=true
BINDING_REBUILD_PASS fri/research ep55 required_inputs=39 voice_inputs=2 checker_ok=true
BINDING_REBUILD_PASS fri/writing ep55 required_inputs=42 voice_inputs=2 checker_ok=true
✔ EP55 口吻讀序分 phase：回看步驟先於動筆，且不認原對話、不覆寫 voice_profile (161.319666ms)
✔ research 的 voice role 允許清單：只放行已綁的口吻 role，未授權的 voice／audience role 仍然紅 (0.14225ms)
✔ checker 與 builder 用同一份 research voice 允許清單：只改 builder 會在這裡紅 (105.911167ms)
✔ 隔離 rebuild：兩份真 root 原件 byte-copy 進 fixture，真 builder 的 required_inputs 逐份對得上 (177.658584ms)
ℹ tests 4
ℹ suites 0
ℹ pass 4
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 515.466542

exit=0
```

另跑 builder 147項全通過；三支 Python 與 voice revision consumer 共38項全通過。第一次命令误帶不存在的 `cowork-voice-tools.test.mjs`，Node 實際只跑 builder 的147項，不能當成 Python 已驗；後來已用正確 `voice-tools.test.mjs` 和 `voice-revision-gate.test.mjs` 補跑38項，原始輸出留證據。不是全專案測試宣稱。

## 本輪檔案指紋

| path | bytes | SHA-256 |
|---|---:|---|
| voice-lexicon-奎叔.md | 12249 | `1a89feaa0425f466a2fb916749c8b2522c4bf1ed21e92b7b56f5c7409339a594` |
| production-guideline.md | 31787 | `f67df8dab2de03d557b1f325c769ca3e986d919c17da7c99a2de09d1c92e001f` |
| cowork-workflow.md | 43707 | `2f56f4e5ae96d25ba8db00311a3d89e9057dd8d3762a34412f7fbf5365e7e74f` |
| tools/build-cowork-brief.mjs | 105090 | `cb00c8493b744d88d9263d0e5e0bdfbb8cdb23780e50a0367f762d30352cd0d8` |
| tools/build-cowork-brief.test.mjs | 180424 | `73557daa3d1392d731e5e2c6643dd7dd9f4f9674162b883dba02159bebd68920` |
| review/cowork-voice-handoff-evidence-2026-09-12.json | 117760 | `7ceafb6263002a0241a41cc9bece36368839b9eb76bcd13a010a525cb8bb550f` |
| review/cowork-voice-handoff-verification-2026-09-12.md | 20203 | `1751192c0450fd1e4b6791fdeb6f1e30dbabd07c8579e025378306c4b0d199e3` |
| ep54/韭菜54.mp3 | 22530075 | `59896c7a9ff557485c01b0876ce2f470fe7a4caa08c4059b3e09b616ccc7c8dc` |

保護基線重算：checked=131，changed=[]。包含既有 EP54 稿／標題／brief 等；新音檔與後續逐字稿不在舊基線，另列來源指紋。不改 Notion、registry、calls、持倉與 frozen raw/witness。

## 1｜EP54 逐字稿完成（ASR 初稿，非全篇人工音聽版）

- [帶時間碼逐字稿](../ep54/ep54-逐字稿.md)，634 cues，覆蓋 00:00–25:10.38；原音檔25:11.882，末尾約1.50秒無文字，未拿模板補收尾。
- 本機 MLX Whisper large-v3-turbo 使用既有模型快取、離線模式與專名 prompt；未外送音檔、未下載模型。較慢的 CPU large-v3 到約09:45 後停止（exit143，主動終止），沒有把這次未完成的 CPU 輸出當成完整轉錄。
- 原模型 SRT／JSON 保留；ASR 修正表只新增 ep54 專名校正與不清楚標記。未變動任何數字；13:53 反覆起話保守保留。所有已發現疑點見 [辨識註記](../ep54/recording-corrections.md)。未完成人工音聽，不能宣稱所有公司或數字均已驗對。
- 自動產生10個短影音機械候選；這不是已挑選的剪輯、完成影片或 Notion 上架。此工單沒有寫 Notion。

實際執行：

```text
$ HF_HUB_OFFLINE=1 PATH="/opt/homebrew/bin:$PATH" /Library/Developer/CommandLineTools/usr/bin/python3 .tmp/ep54-transcript-lexicon-g-20260912/transcribe-mlx.py
DONE model=mlx-whisper-large-v3-turbo segments=634 srt=/Users/chenkuichen/app/test/docs/self-media/podcast/ep54/韭菜54-mlx.srt
exit=0

$ /opt/homebrew/bin/ffprobe -v error -show_entries format=duration,size -of json ep54/韭菜54.mp3
{"format":{"duration":"1511.882358","size":"22530075"}}
exit=0

$ node tools/build-transcript.mjs ep54 --srt ep54/韭菜54-mlx.srt --model mlx-whisper-large-v3-turbo
=== EP54 逐字稿 ===
全長 25:10（1510 秒）· 634 句 · 收斂重複 0 句
ASR 修正命中 25/61 條
  ⚠ 沒命中（本集用不到，或該從表裡拿掉）：日月光跟星星、美國公在那邊、洗得上溫暖、雙脈破月線、買涮涮的錢、磁帳根本、子彈幹板、華邦金人、迴圈融資、油漆燃氣、漲跌加速、幾漲幾跌、互相對坐、子彈幹嘛、租群表態、農資結構、外接來講、中美金、環球金、矽晶園、遠東瀛、音樂達、連總會、出全息、創新版、算總漲、量金金、微影、偽創、里程、新興、加選、簡達、唯創、摘盤、掉軌

寫出 ep54/ep54-逐字稿.md
寫出 ep54/transcript-timing.json
寫出 ep54/collapsed-cues.json
已自動產生短影音候選 ep54/shorts-candidates.json（不等於已定案或已進 Notion）

exit=0
```

### 要求的完整四段 stdout

```text
$ python3 tools/script-vs-delivery.py 54
=== EP54 稿 vs 實錄 ===
比對集號 EP54（指定集號）  稿源 ep54/draft.md  實錄 ep54/ep54-逐字稿.md
稿 5,997 字 / 實錄 6,671 字 → 實錄是稿的 111%

--- 1) 開場（前 400 字）---
  盤面詞 0 / 生活詞 3 → 生活開場
  大家好歡迎收聽韭菜之聲我是奎叔最近天氣不知道大家有沒有感受到反正南部這邊我是覺得終於可以穿上薄外套然後不用怕曬黑的日子了但是就是換季就會過敏嘛不知道是不是年紀到了這樣然後有觀眾視訊我說上一集我說我現在…

--- 2) 稿上有、實錄比對不到（他跳過的候選，非拒唸判定）：96 段 ---
  [0%] 大家好，我是奎叔，歡迎回到韭菜之聲。
  [0%] 但我跟你講，只看這個數字，這禮拜就白過了。
  [0%] 不能只看到指數紅，就提高持股的信心。
  [0%] 禮拜一還有九千九百七十九億，今天剩七千六百零七億。
  [0%] 櫃買指數這禮拜跌百分之一點七三，是加權那個百分之零點七九的兩倍多。
  [0%] 中小型股真的跌得比大型股重。
  [0%] 我拿它當線索，不拿它當訂單。
  [0%] 那看到什麼，我會把判斷改掉？
  [0%] 下禮拜有一大堆公司要出來講話。
  [0%] 台股電子從上游到下游，基本上整條鏈都要站到法人面前，一家一家講第三季。
  [0%] 面試週有一個特性，同一天走出面試間的人，結果不會一樣。
  [0%] 這件事等一下第二段會很重要。
  [0%] 兩個名額，兩個都掛現金，一檔都沒選。
  [0%] 當時我選擇空手，等條件更完整的標的。
  [0%] 這禮拜加權跌百分之零點七九、櫃買跌百分之一點七三。
  [0%] 不過我要講清楚，空手不計入命中率。
  [0%] 我們的分母只算正式點名的預測，沒點名就不算。
  [0%] 所以這一格是做對了決定，不是加了一分。
  [0%] - 全新，二四五五，當時寫「已發動、追高別上」。
  [0%] - 昇達科，三四九一，「看戲別當佈局」。
  …另 76 段（完整清單見 --all）

--- 3) 實錄有、稿上沒有（他自己加的候選 — 最該學的）：113 段 ---
  [0%] 大家好,歡迎收聽韭菜之聲，我是奎叔，最近天氣不知道大家有沒有感受到,反正南部這邊我是覺得終於可以穿上薄外套,然後不用怕曬黑的日子了。
  [0%] 不知道是不是年紀到了這樣。
  [0%] 然後有觀眾視訊我說,上一集我說,我現在是看多嘛。
  [0%] 可是為什麼?就是叫大家要保守,就是資金不會不要。
  [0%] 所以,大家要保留現金不會,但是我不會去看空臺股,尤其是科技型別的股票。
  [0%] 整個市場雖然跟現在的產業是有一所背離,但是我還是覺得,大家就是慢慢地等待機會,然後逢低逢低地慢慢佈局。
  [0%] 我覺得就是,如果從明年來看,我覺得今年的九月應該是,
  [0%] 但最近的近期低點,我是覺得在七月底那一波嘛。
  [0%] 我發現基本上,大家如果持股比較多的話,你會發現基本上,持股的那個線圖,是七月底,然後在八月之後,直接一個反彈。
  [0%] 那,回頭來看的話,大家是不是覺得七月底那一波,沒跟到是不是覺得有點可惜?是我的話,我會覺得很可惜。
  [0%] 如果是七月底才開始玩股票,人會覺得,哇,那怎麼買,你怎麼賺。
  [0%] 那,我們先到第一段的大盤周報好了。
  [0%] 雖然我是說,如果權值股先上漲,那櫃買的這種小型股應該會有一個延續的波段,但是延續好像只有一天就沒有。
  [0%] 那成交金額其實它也在說,從禮拜一的9979點,然後收在47億,收在今天的成交的金額只剩下7607億。
  [0%] 所以大家就是,如果跟著投信買的話,大家可以稍微注意一點。
  [0%] 就是,我覺得一整年下來啦,就是從,大家就是如果也常常在聽我的股票的話,
  [0%] 從今年1月到現在,基本上外資基本上都站在賣方,但是臺股還是不斷的創新高。
  [0%] 那加權值小跌了0.79%,所以櫃買還是跌了兩倍多。
  [0%] 所以,我相信大家的傷害是真的不小,但是如果,
  [0%] 所以大家不要太在意現在的波動。
  …另 93 段（完整清單見 --all）

--- 4) 稿內數字 8 個，實錄對不上 6 個（候選，非唸錯判定）---
  2026  56  52  54  09  3
  ⚠ 稿寫「1397」他唸「一千三百九十七」也會落進這裡，不等於他唸錯。

exit=0
```

預設每段只印20個例子；已另跑 `--all`、exit0。[完整113段新增候選／96段跳過候選全文](ep54-script-vs-delivery-2026-09-12.txt)，[未截句 JSON](ep54-script-vs-delivery-2026-09-12.json)。沒有把113段一律判成自發口吻；工具分句長短、ASR、同義句及中文／阿拉伯數字都會影響結果。第4段含標題年份／集號等文件數字，不能叫做「6處口誤」。

```text
$ python3 tools/script-vs-delivery.py --latest-before ep55
=== EP54 稿 vs 實錄 ===
比對集號 EP54（--latest-before 55）  稿源 ep54/draft.md  實錄 ep54/ep54-逐字稿.md
稿 5,997 字 / 實錄 6,671 字 → 實錄是稿的 111%

--- 1) 開場（前 400 字）---
  盤面詞 0 / 生活詞 3 → 生活開場
  大家好歡迎收聽韭菜之聲我是奎叔最近天氣不知道大家有沒有感受到反正南部這邊我是覺得終於可以穿上薄外套然後不用怕曬黑的日子了但是就是換季就會過敏嘛不知道是不是年紀到了這樣然後有觀眾視訊我說上一集我說我現在…

--- 2) 稿上有、實錄比對不到（他跳過的候選，非拒唸判定）：96 段 ---
  [0%] 大家好，我是奎叔，歡迎回到韭菜之聲。
  [0%] 但我跟你講，只看這個數字，這禮拜就白過了。
  [0%] 不能只看到指數紅，就提高持股的信心。
  [0%] 禮拜一還有九千九百七十九億，今天剩七千六百零七億。
  [0%] 櫃買指數這禮拜跌百分之一點七三，是加權那個百分之零點七九的兩倍多。
  [0%] 中小型股真的跌得比大型股重。
  [0%] 我拿它當線索，不拿它當訂單。
  [0%] 那看到什麼，我會把判斷改掉？
  [0%] 下禮拜有一大堆公司要出來講話。
  [0%] 台股電子從上游到下游，基本上整條鏈都要站到法人面前，一家一家講第三季。
  [0%] 面試週有一個特性，同一天走出面試間的人，結果不會一樣。
  [0%] 這件事等一下第二段會很重要。
  [0%] 兩個名額，兩個都掛現金，一檔都沒選。
  [0%] 當時我選擇空手，等條件更完整的標的。
  [0%] 這禮拜加權跌百分之零點七九、櫃買跌百分之一點七三。
  [0%] 不過我要講清楚，空手不計入命中率。
  [0%] 我們的分母只算正式點名的預測，沒點名就不算。
  [0%] 所以這一格是做對了決定，不是加了一分。
  [0%] - 全新，二四五五，當時寫「已發動、追高別上」。
  [0%] - 昇達科，三四九一，「看戲別當佈局」。
  …另 76 段（完整清單見 --all）

--- 3) 實錄有、稿上沒有（他自己加的候選 — 最該學的）：113 段 ---
  [0%] 大家好,歡迎收聽韭菜之聲，我是奎叔，最近天氣不知道大家有沒有感受到,反正南部這邊我是覺得終於可以穿上薄外套,然後不用怕曬黑的日子了。
  [0%] 不知道是不是年紀到了這樣。
  [0%] 然後有觀眾視訊我說,上一集我說,我現在是看多嘛。
  [0%] 可是為什麼?就是叫大家要保守,就是資金不會不要。
  [0%] 所以,大家要保留現金不會,但是我不會去看空臺股,尤其是科技型別的股票。
  [0%] 整個市場雖然跟現在的產業是有一所背離,但是我還是覺得,大家就是慢慢地等待機會,然後逢低逢低地慢慢佈局。
  [0%] 我覺得就是,如果從明年來看,我覺得今年的九月應該是,
  [0%] 但最近的近期低點,我是覺得在七月底那一波嘛。
  [0%] 我發現基本上,大家如果持股比較多的話,你會發現基本上,持股的那個線圖,是七月底,然後在八月之後,直接一個反彈。
  [0%] 那,回頭來看的話,大家是不是覺得七月底那一波,沒跟到是不是覺得有點可惜?是我的話,我會覺得很可惜。
  [0%] 如果是七月底才開始玩股票,人會覺得,哇,那怎麼買,你怎麼賺。
  [0%] 那,我們先到第一段的大盤周報好了。
  [0%] 雖然我是說,如果權值股先上漲,那櫃買的這種小型股應該會有一個延續的波段,但是延續好像只有一天就沒有。
  [0%] 那成交金額其實它也在說,從禮拜一的9979點,然後收在47億,收在今天的成交的金額只剩下7607億。
  [0%] 所以大家就是,如果跟著投信買的話,大家可以稍微注意一點。
  [0%] 就是,我覺得一整年下來啦,就是從,大家就是如果也常常在聽我的股票的話,
  [0%] 從今年1月到現在,基本上外資基本上都站在賣方,但是臺股還是不斷的創新高。
  [0%] 那加權值小跌了0.79%,所以櫃買還是跌了兩倍多。
  [0%] 所以,我相信大家的傷害是真的不小,但是如果,
  [0%] 所以大家不要太在意現在的波動。
  …另 93 段（完整清單見 --all）

--- 4) 稿內數字 8 個，實錄對不上 6 個（候選，非唸錯判定）---
  2026  09  52  54  56  3
  ⚠ 稿寫「1397」他唸「一千三百九十七」也會落進這裡，不等於他唸錯。

exit=0
```

### 第3段該怎麼用

較明確的新增主題：00:00–01:26 生活開場與觀眾問看多為何仍保守；04:40–07:08 談持倉看板、備課與狼人殺式遊戲；15:14 後談籌碼方法在逆風期的侷限；收尾帶生活近況。這些與原稿對照可找得到主題差異，逐句文字仍以實際音檔為準。

**結論不是再多塞幾句「我覺得」。** 口吻修訂稿比原稿多，但實錄仍有大量個人判斷、例子與生活連結。下集可把已確認的人物反應與觀眾疑問寫成自然轉場，未知反應仍問本人；不要因單集補講就把每段都改成固定吐槽。這是本次差異觀察，尚非因果驗證或跨集穩定結論。

沿 `voice-edit-verify.py.metrics` 同一詞表計數，先用稿錄工具剝除檔頭／時間碼／辨識註記，唯讀取得：

```json
[
  {
    "path": "ep54/draft.pre-voice-edit.bak.md",
    "chars": 5859,
    "dash": 0,
    "bold": 65,
    "neg": 2,
    "voice": 4,
    "k": 0.5859,
    "voice_per_10k": 6.82710360129715
  },
  {
    "path": "ep54/draft.md",
    "chars": 5972,
    "dash": 0,
    "bold": 0,
    "neg": 0,
    "voice": 30,
    "k": 0.5972,
    "voice_per_10k": 50.23442732752847
  },
  {
    "path": "ep54/ep54-逐字稿.md",
    "chars": 6671,
    "dash": 0,
    "bold": 0,
    "neg": 2,
    "voice": 102,
    "k": 0.6671,
    "voice_per_10k": 152.90061460050967
  }
]
```

舊稿6.8→修訂50.2→ASR實錄152.9／萬中文字。這只證明固定詞表的出現密度，不能證明修訂的30次全被照念；ASR約102次也不能都歸功於修訂。沒有調高 gate 門檻或自動改詞庫 B/C。

### Python／consumer 實跑輸出

```text
$ node --test tools/voice-tools.test.mjs tools/voice-revision-gate.test.mjs
✔ 真 Python 通過純口吻；四種改動各非零，不能靠自審宣稱 PASS (264.863333ms)
✔ 原稿 SHA 比原始 bytes，非法 UTF-8 在 Python 之前就擋下 (8.43025ms)
✔ 初稿無 voice-only 宣稱與 EP54 舊集均不追套 (1.902333ms)
✔ 來源漂移、缺件、越界、symlink與自比均擋下 (4.967417ms)
✔ Python失敗與驗證途中稿變動不放行 (6.307416ms)
✔ parent symlink 自比／跨集與 hardlink 自比均拒絕 (5.786959ms)
✔ 實際 self-review consumer 接到 Python，當版來源與四問有效仍擋數字改寫 (54.748458ms)
✔ --latest-before 挑最近一集「稿與逐字稿都有」的，不是機械 ep-1 (61.970167ms)
✔ --latest-before 收 epNN 寫法，且是嚴格小於 (121.167875ms)
✔ 稿源 draft.md 優先、staged 為 fallback (95.327541ms)
✔ 完全同文不得報成全段遺漏（舊版 quartile<=1.0 會把整份稿當候選） (102.71175ms)
✔ 開場 0/0 判無法判定，不得擅自當直接進盤 (147.607625ms)
✔ 逐字稿檔頭從**最早**的招呼語切，不照詞表順序（各位好在前、大家好在後） (181.809709ms)
✔ 候選段落與數字都明講是候選，不宣稱是拒唸／唸錯 (101.747041ms)
✔ 預設 podcast 根取工具檔位置，不看 cwd (80.418791ms)
✔ 缺件給清楚訊息與非 0 exit，並寫明不阻擋寫稿 (247.268833ms)
✔ 真 repo：既有 `script-vs-delivery.py 49` 數字用法照舊可跑 (85.04825ms)
✔ 四項硬比較：同文 PASS，且只宣稱這四項 (71.733ms)
✔ 動到阿拉伯數字必 FAIL 且 exit 1 (61.647208ms)
✔ 動到中文數字串必 FAIL 且 exit 1 (53.169833ms)
✔ 動到單字中文數字+量詞必 FAIL 且 exit 1 (53.416167ms)
✔ 動到標題必 FAIL 且 exit 1 (62.631708ms)
✔ 動到marker必 FAIL 且 exit 1 (39.009708ms)
✔ 普通中文字不當數字：只改口吻不誤擋 (117.647542ms)
✔ --metrics-json 走 stdout，不寫任何檔（舊版可用它覆寫原稿） (84.48925ms)
✔ --metrics-json 的 exit code 與逐項結果跟人看模式一致（FAIL 不得被 JSON 吞掉） (95.889042ms)
✔ 舊寫法 `--metrics-json <out.json>` 明確退回，不默默把路徑當第三個稿 (43.807834ms)
✔ IO 與用法錯誤可解讀、exit 2、無 traceback (157.619041ms)
✔ 歸屬分類：自發／拒唸／無法歸屬各自要有證據 (43.916375ms)
✔ 錄音講過的詞永遠不會被標成拒唸（舊版 j>0 && s==0 就判拒唸） (41.978625ms)
✔ 稿寫過又自發講過的詞不得標成「純自發」 (44.142709ms)
✔ 0 組成對集不假裝有證據：不印判定表、exit 2 (109.257042ms)
✔ 真 repo：語料就是 voice-lexicon-奎叔.md 宣稱的 15 組成對集 (66.97075ms)
✔ errors=ignore 下這兩份壞檔會被看成同一份（fixture 本身的前提要成立） (0.196917ms)
✔ voice-edit-verify：非法 UTF-8 不得印 PASS，要 exit 2 且訊息可讀 (73.318833ms)
✔ script-vs-delivery：非法 UTF-8 是資料問題 exit 2，與缺件 exit 1 分得開 (89.355875ms)
✔ voice-lexicon-attribution：語料非法 UTF-8 不得靜默略過 (37.129416ms)
✔ 三支工具沒有任何寫檔路徑 —— 「唯讀」是可反證的，不是 docstring 的自述 (1.917917ms)
ℹ tests 38
ℹ suites 0
ℹ pass 38
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 2681.44125

exit=0
```

### 本輪新增音檔產物／修正表指紋

| path | bytes | SHA-256 |
|---|---:|---|
| tools/asr-fixes.json | 42114 | `92a9b8138cf2fa66ceaa7cfc21487ba8ea373b0adaeeaa0465e7cd6bf07165fc` |
| ep54/ep54-逐字稿.md | 27902 | `90e4d6be067adfa1dcb31d75b18214f6dffd77bedd7a792a42b8ab4c559cedd3` |
| ep54/韭菜54-mlx.srt | 44233 | `74eda7c7810c2a92129d0e7db3ca54e3341aa133ed136d53c00ba743c44cd218` |
| ep54/韭菜54-mlx.json | 355622 | `a21019223a0f6e24978807f1ceec194807001bdbced4315be51677c5bfe6a8b4` |
| ep54/transcript-timing.json | 104222 | `03b78609c6218f12326d0e8dc68ed55c7040e5cab7504d1979018eb5ba9b39d5` |
| ep54/collapsed-cues.json | 425 | `3fa0aefc254c087e43290f558f0613db04de65a5c42db004c70ddc34a604c290` |
| ep54/keep-repeats.json | 236 | `bc159db82b3cbe078e1ead464b3b62998acb060656f219843e5709c3dd831c28` |
| ep54/recording-corrections.md | 2563 | `80c3ed2564c8e5643bb3955385958038344a94d273583e07bb8678d34713580d` |
| ep54/shorts-candidates.json | 6825 | `4099dd7f46725340387709f7cfd3b71dd9babfde0d8b207bec081e28b6932813` |
| review/ep54-script-vs-delivery-2026-09-12.txt | 21130 | `650148a7dcb5b22f6fadaf0d3cf9ee7632665ac1556a18ac28c6beb12e3357a1` |
| review/ep54-script-vs-delivery-2026-09-12.json | 24568 | `5db481512a14ad15dd921eed1eab31c0c243f7ff6b63b26f1d6c2611eff6c271` |

最後再驗保護基線：131檔、changed=[]。既有 EP54 稿、標題、brief／raw、registry與交易事實未動；排程本身未改。

本機獨立文字複核另指出08:52成長率、08:57佔比、20:04 EPS及08:06電力單位的ASR風險，已追加辨識註記。這些仍待音聽，沒有用原稿回填成逐字稿。數字比對僅掃阿拉伯數字，不能把工具通過當成市場數字全對。

```
$ node --test tools/build-transcript.test.mjs
✔ 逐字稿寫出後自動產生候選，且候選綁 current transcript-timing sha (30.951834ms)
✔ --check 維持只驗不寫，不偷生候選檔 (26.661833ms)
✔ 上架音檔的廣告與非母帶界線直接寫入逐字稿，錯集來源不接受 (54.21875ms)
ℹ tests 3
ℹ pass 3
ℹ fail 0
exit=0
```
