# 長期記憶 A–G 實作與驗收｜2026-09-14(Mon)

## 結果與界線

**本日後續：** 本人已授權外送，Claude第二／最後輪複核均實際完成，先前「第二輪被擋」是當時狀態。追加的finally清理例外修復已互審；Code限定交付三維均10.0，整件仍有Cowork paras缺陷與A/C原排期，未宣稱全案完成。[雙向原文簽字](long-term-memory-mutual-review-2026-09-14.md)／[本輪測試與新SHA](long-term-memory-mutual-review-2026-09-14-evidence.json)。原收據保留為前一版本，不用其舊hook SHA冒稱現行。

B 錄後候選自動化、E 紀錄核對、F 分工已完成。D 指定三种排版已補測，另找到尚待 Cowork 修的無換行反例；不宣稱全綠。A／C 依細項指定在 2026-09-16(Wed) 首次無人值守結果落檔後才實作，本次沒有改研究 brief 契約或排程。

逐字稿真正 producer → 錄後候選的整合路徑已跑隔離 fixture；EP54 使用現有真實逐字稿补跑候選，不重製或覆蓋已校正的逐字稿。尚未發生的週三自然排程不算已驗。

完整每檔 bytes／SHA、命令與原始 stdout／exit： [JSON 驗收收據](long-term-memory-2026-09-14-evidence.json)。
Cowork 待修：[反證工單](voice-memory-cowork-followup-2026-09-14.md)。已掛進固定 workflow，尚未確認 Cowork 已讀或修完。

## A｜延後，先核對真實裁決來源

當前 owner-rulings SHA f4c8c9d98ab141c597fd26eab032d6b9c19d9de5dcf49ee97c6903e921838889；16005 bytes。
實測34筆，9 true／25 false，並非工單8／26。只可把 true 的原文標成「本人原話」；false 也不能一概叫本人選項，R034自己明寫由實錄推定。

不改 append-only 原件。README 原來同時要求 append-only 又回寫舊 superseded_by，自相矛盾已修為新行 supersedes、反向由讀取端推導。R034 來源問題交 Cowork 追加更正，不採直接改舊行 proposed 的建議。

週三觀察結果先封存：trigger → raw／witness → research prepare → Cowork → writing check 的實際回執與失敗位置；之後才單独提交裁決綁定改動，驗 research/writing × wed/fri，不追綁 EP54。這是排期與開工條件，並未另建排程。

> 2026-09-14(Mon) 後續更新：本人另授權 Claude Code 窄修 D 的 `paras()`；長串、短尾與合併上界已修，Codex 已獨立驗收並同版重算14組。詳見 [修復與四項實跑](paras-fix-2026-09-14.md)。本文下方 D/G 數字保留為修前歷史，不再代表 current。A/C 排期維持週三實跑之後。

## B｜錄後自動產候選，不自動入庫

接線：`tools/build-transcript.mjs` 完成逐字稿 → `tools/lib/post-transcript-voice.mjs` → 新 `tools/voice-lexicon-candidates.py` → `data/voice-lexicon-candidates/epN.json`。

只取截至本集的成對 draft／逐字稿，綁 sources SHA/bytes；不取未来集，不以 staged 代 canonical。缺稿留 GAP、缺当前逐字稿明報；工具故障保留逐字稿，舊 READY 會改 GAP，避免下集誤用舊候選。check 模式唯讀；同输入重跑一致；不寫詞庫、gate、Notion、registry、持倉。

EP54 實跑：
```text
VOICE_CANDIDATES_CANDIDATES_READY ep54 pairs=14 candidates=14 filtered=42 path=data/voice-lexicon-candidates/ep54.json auto_promote=false
exit 0
```

語料14組：EP33、35、36、39、42、44、45、46、47、48、49、50、51、54。EP31 訪談、EP52 未分離廣告排除；EP53 無 canonical draft 不借 staged。無錄音 binding 的舊稿標未證實錄前版本，不能據此下永久禁令。

56個監測詞，14項候選：自發6項「沒辦法、我相信、看一下、說真的、齁、扯」；稿有錄無8項「各位好、非投資建議、不報明牌、觀念分享、用散戶視角、與大戶座談、韭菜之力、我手上」。每筆集號、稿錄次數、原文與篩除理由皆在候選JSON及收據。

篩掉的例子：

- 「嚇到」出現3次但僅2集，不能湊3集。
- 「偷偷收貨」2次但只有1集。
- 「講一下」稿曾寫1集，不能說稿從沒寫過。
- 「買進就漲停」實錄有10次，不能列拒唸候選。
- 「老實說／坦白講」有本人准用裁決，不因統計再次禁用。

門檻適合作候選，不適合直接作口吻定論。單字「扯」實際例句有「扯遠」，不是驚訝反應；ASR缺字、講者、廣告、稿版本都會改歸屬。這是限定監測詞的工具，未宣稱自由發現全部新口頭禪。詞庫由 Cowork 核可／維護，Code只提供反證與接線。

累積時序每集保留跳過／新增的 adaptive 候選、固定 cover<0.35、千字分母、平均覆蓋率；`cleaned_metrics` 排除標題與內部標記供趨勢比较，外層 raw 只重現舊工具。不混比較母體。

## C｜研究熟包設計同意，兩處需調整

本輪只做規格評估，未新增 brief.research.md producer，也未更改 build-cowork-brief。

同意七項內容：市場判斷與數據、族群角色與續航條件、週三定調候選、本集核心論證及算式、開獎表、source/as-of、非空開放問題。數據整理、窗口計算與已知研究記憶由程式承接；主題採用由 Code 與本人核對，Cowork 保留觀點形成、反證、敘事與寫稿。

兩個修正：

1. 驗收應為「不用重新整理原始資料就可寫稿」。主動核對 PDF 關鍵原文是正常研究，不當失敗；必須打開原件補基礎素材才能寫，才列供料缺口。不得為迎合不開PDF硬補不存在的數字。
2. 分 wed/fri：週三一字定調需兩維度；週五不強套。資料事实、計算、假說、本人裁決分層，有來源且能被反駁；不是程式把所有投資結論預先寫死。

原稿品質不佳不能只凭架構推定唯一原因；原料整理解耦、聲音校準、最終整稿審查都需分別驗。A先小變更驗完，再C，保留失敗可歸因性。

## D｜三類測試通過；額外反例公開待修

```text
ASR_LAYOUT a_normal {"legacy_segments":150,"current_segments":150,"input_han":6000,"retained_han":6000}
ASR_LAYOUT b_comma_only {"legacy_segments":150,"current_segments":150,"input_han":6000,"retained_han":6000}
ASR_LAYOUT c_short_lines {"legacy_segments":0,"current_segments":150,"input_han":6000,"retained_han":6000}
ASR_LAYOUT b_flat_comma_only KNOWN_GAP {"legacy_segments":1,"current_segments":1,"input_han":6000,"retained_han":6000}
```

正常标點／多行只有逗號／一行一短語，都是6000字全保留且150段；短行負控制0段（<20）、現版150（>100）。
額外無標點終止／無換行長串仍1段；原因是 paras 直接收下超長 seg。依R036不代改工具，已在工單列反證与尾部短buf遺失風險。

```bash
node --test tools/build-transcript.test.mjs tools/voice-lexicon-candidates.test.mjs tools/voice-tools.test.mjs tools/voice-paras-layout.test.mjs tools/voice-revision-gate.test.mjs
# tests 52; pass 51; fail 0; todo 1; exit 0
VOICE_PARAS_STRICT=1 node --test tools/voice-paras-layout.test.mjs
# pass 1; fail 1; todo 0; exit 1
```

已知缺口不是放行成功。一般套件的 TODO 明標待修，嚴格負例確實退出1；修後須同一反例通過再收TODO。

舊 `review/_to_delete/script-vs-delivery.py.bak` 12049 bytes 已移垃圾桶 `/Users/chenkuichen/.Trash/script-vs-delivery-20260914-08d20363.py.bak`，可恢復；尚未清空垃圾桶，不宣稱釋放12KB。舊局部算法留在測試負控制，未刪歷史review。磁碟讀回14GiB可用。

## E｜分類正確，接受最後改稿者重簽

```text
E_LEDGER_PASS rows=10 M2=5 unique_call_id=1 trigger=false source_sha=e0660264a9bfdf42635b3d16805ff46e9a5f39edf8a75f50074ffabb4755629b prior_review_sha_found=true historical_resign=false
node tools/review-error-ledger.mjs
M2: 5 次
觸發卡本次新增：0 張
exit 0
```

是流程量測M2／process-fix、不計投資觸發，無需改schema、不刪紀錄。當前 EP54 draft SHA 與 entry所指e066…一致，review存在35a5…；驗到這些並不代表重新審過Notion或重新簽EP54。接受規則：**不論 Code 或 Cowork，改稿後舊 script SHA 自審失效，最後交付版由改稿者重簽。** 已寫固定入口；歷史稿／自審不補造。voice-revision gate既有反例（數字、標題、marker、baseline、驗證中變稿）一併實跑。

## F｜R036 已接固定入口

workflow明列五份Cowork owned原件（詞庫、回看規範、三支Python）。Code沒有編輯它們，這輪新增工具只是producer接線衍生器。清除 workflow 中兩處「Code維護根詞庫／回看規範」的舊說法。候選JSONapproval亦改Cowork。詞庫本輪SHA由6a68…變758e…是Cowork新增F區，與使用者新版工單吻合，不冒稱它整輪沒變。

## G｜基準重算，不能拿錯名次說改善

```text
{"scope": "all current paired drafts; includes interview/ad, legacy reproduction only", "prior_n": 15, "prior_median": 24.777, "min": 19.604, "max": 30.503, "ep54": 26.683, "rank_low_first": 13, "total": 16}
{"scope": "eligible cleaned pairs", "prior_n": 13, "prior_median": 24.777, "ep54": 26.683, "rank_low_first": 10, "total": 14}
```

原16組重現：前15中位24.777、EP5426.683，**第13/16低**；可比清洗14組是第10/14低。兩者都不能稱第3低。
當前資料未顯示已達成減少補充的目標，也不能用單集斷定改善永遠不可能。固定4gram低覆蓋是差異代理，不是人工確認「被迫補稿」；需要結合原段內容判斷，保留有價值的即興。EP55須有實錄才追加時序與第3項，未錄前不杜撰。

## Claude 互審與未結項

第一輪真實Claude Sonnet完成（原文 `.tmp/voice-memory-20260914/claude-review.md`）：標題汙染、裁決歸屬、append-only矛盾、集號驗證不一致。Code已修自身接線与測試，R034交Cowork追加澄清。Claude建議直接改舊行降級不採，理由是append-only；雙方不能憑推定製造本人裁示。

第二輪送出內部程式審查與統計brief被外送安全審核拒絕；未繞過、未宣稱複審通過。需要本人對這份特定payload給Claude的授權。Cowork工具反例已落檔並加固定入口連結，但未宣稱Cowork已開工。上述是明確剩餘事項，不用自評10/10替代驗證。

### 後續結案更新：本人授權後（2026-09-14 Mon）

以上為當時狀態。本人後續已授權Claude Code窄修paras；Round6–8真實實作與反證後，長串、吞尾、合併超界均修正。Codex／Claude各自重跑九檔126項全過、無TODO，D限定範圍雙方三維10/10核可。EP54候選及14組歷史已同版重算，固定新增段數指標26.833／千字，第10/14低，未顯示口吻改善。完整四項stdout、SHA與互審原文見頁首修復報告連結。A/C仍維持週三自然排程之後；不由本輪測試代替自然排程回執。
