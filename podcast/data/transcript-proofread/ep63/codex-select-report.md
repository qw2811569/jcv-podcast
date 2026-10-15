# EP63 前集實錄選定報告

結果：**已選定（PASS）**。Codex 以非產出方身分核對 Claude Code 產出的逐字稿；21 項來源、exact bytes 與正文比對全部通過，既有 CLI 成功建立 generation 1，authority 與選擇收據讀回一致。

- 核對時間：2026-10-15(Thu) 03:01:25 CST（Asia/Taipei）。
- 交接用途：EP64，2026-10-16(Fri) 研究的前集實錄。
- physical cwd：`/home/chenkuichen/app/jcv-podcast/podcast`；repo：P3。
- 主機：`jcv-code-dev`；live metadata project：`serious-courage-498515-g0`；共用環境 revision 28／check PASS。
- repo HEAD（唯讀核對）：`d10ae993cc5d0bd75b2fbf02f229225c90e129db`。
- 依據：`cowork-workflow.md:218`，2026-10-03(Sat) 前集逐字稿權威。
- 本次只選定 EP63，不代表 EP64 research brief 已建立或凍結，也不代表整份逐字稿已人工聽校。

## 候選與實算 identity

選定前 `node tools/select-prior-transcript.mjs ep63 --list` 回傳 authority=null，候選僅一份：

| path | 實算 SHA-256 | bytes | review_status |
| --- | --- | ---: | --- |
| `ep63/ep63-逐字稿.md` | `c275a639bb94bf5362ba84ab63d87e08a17345334a3cb62054679ab1295484a9` | 29784 | asr_draft |

provenance：`ep63/transcript-receipt.json`；實算 SHA-256=`d9ba437b2f84f5a472d0a373c70ca39ef2dcb4403fcfb3ac7d1175566fa297af`；2125 bytes。與候選清單所綁的 receipt SHA 完全一致。

## receipt 所列來源與輸出

以下逐檔以原始 bytes 實算 SHA-256 與 byte count，全部等於 `ep63/transcript-receipt.json`，未正規化或改寫檔案：

| path | 實算 SHA-256 | bytes | 結果 |
| --- | --- | ---: | --- |
| `ep63/published-audio/asr-large-v3/ep63-firstory.srt` | `1b4d248df04917ff4d48eccc102b20d19a6f47124cc19fd94ead23389c540626` | 44043 | PASS |
| `ep63/published-audio/ep63-firstory.mp3` | `c75f3bfcdac8e1498b48db7845eb8bd977e5e3524bfbafa6413f5ef59164dfa9` | 26669865 | PASS |
| `tools/asr-fixes.json` | `6347945ab4cd4124f6137ead0abbfdbe38977809d18a04699f0e5d67f390e57e` | 80752 | PASS |
| `tools/build-transcript.mjs` | `bda9a6e167c46897ed0651429131d45e3990adc74900146098d289b55e706931` | 26782 | PASS |
| `tools/lib/shorts-candidates.mjs` | `d98f47e1be473506ba994b3edc49f2cd6a377982001e1932493fb11f8cd77814` | 5528 | PASS |
| `ep63/published-audio-source.json` | `66a7c251e0afc0988746ad13536348515b4ab25a445d42785a2dd5b1f63ad39a` | 1298 | PASS |
| `ep63/ep63-逐字稿.md` | `c275a639bb94bf5362ba84ab63d87e08a17345334a3cb62054679ab1295484a9` | 29784 | PASS |
| `ep63/transcript-timing.json` | `cc5fd8bb86a8bbe9bee35c623478c695d236ac9198c2b91abf21b445f3391c29` | 97651 | PASS |
| `ep63/collapsed-cues.json` | `aed974fb21c060c9dcb5cacd2abb770f0de772b20d345f3fc1254112a4b55f22` | 206 | PASS |
| `ep63/shorts-candidates.json` | `c7af8a0f3dc437928a299c9b57af06c1711d556162ad51e5d5421175c87934b4` | 6761 | PASS |

音檔另與 `ep63/published-audio-source.json` 的 path／SHA／bytes 核對一致；receipt 的 binding=`published_audio_source`、verified_against_file=true。來源為正式上架 Firstory 音檔，非錄音母帶；本輪核對本機檔案與既有來源收據，未重新下載或獨立驗證 RSS。

## 49 條集別修正

提案：`data/transcript-proofread/ep63/proposed-fixes.json`；實算 SHA-256=`e66197da9401ca7135c4d87825ce31de548c6da0831a8b42fbdc105e7084f9fb`；26633 bytes。

`tools/asr-fixes.json` 的 ep63 陣列與提案的 fixes 陣列均為 49 條；逐條 from／to、順序完全相同，無新增、漏項或調序。以下各列皆 PASS：

| 序號 | from | to |
| ---: | --- | --- |
| 1 | 為什麼微創他幾乎沒動 | 為什麼緯創他幾乎沒動 |
| 2 | 跌最多的其實是星星 | 跌最多的其實是欣興 |
| 3 | 9月營收旁邊的付出 | 9月營收旁邊的附註 |
| 4 | 半導體測試的碳針 | 半導體測試的探針 |
| 5 | 唯一上漲的是宏傑 | 唯一上漲的是宏捷 |
| 6 | 基板跟波纖跟銅箔 | 基板跟玻纖跟銅箔 |
| 7 | 主專廠電路闆闆材 | 組裝廠電路板板材 |
| 8 | 跟業大在做什麼 | 跟英業達在做什麼 |
| 9 | 國際呢,華新科 | 國巨呢,華新科 |
| 10 | 跟聯邦在做這個 | 跟聯茂在做這個 |
| 11 | 跟夜達他這周 | 跟英業達他這周 |
| 12 | 碳針在上禮拜 | 探針在上禮拜 |
| 13 | 最多的是緊縮 | 最多的是景碩 |
| 14 | 同胞的營造廠 | 統包的營造廠 |
| 15 | 臺積電的發售 | 臺積電的法說 |
| 16 | 緊縮跌了快 | 景碩跌了快 |
| 17 | 南電加緊縮 | 南電加景碩 |
| 18 | 南丁有小跌 | 南電有小跌 |
| 19 | 星星呢九月 | 欣興呢九月 |
| 20 | 博鮮部同博 | 玻纖布銅箔 |
| 21 | 斜率頓化了 | 斜率鈍化了 |
| 22 | 9月越減的 | 9月月減的 |
| 23 | 九檔對唱單 | 九檔對帳單 |
| 24 | 九檔對賬單 | 九檔對帳單 |
| 25 | 比法輪預估 | 比法人預估 |
| 26 | 連貿沒有 | 聯茂沒有 |
| 27 | 像一夜打 | 像英業達 |
| 28 | 臺波漲停 | 台玻漲停 |
| 29 | 就是硬廣 | 就是應廣 |
| 30 | 電子全職 | 電子權值 |
| 31 | 電子全子 | 電子權值 |
| 32 | 獲利瞭解 | 獲利了結 |
| 33 | 我是虧書 | 我是奎叔 |
| 34 | 採光電 | 台光電 |
| 35 | 萊雅克 | 南亞科 |
| 36 | 臺大店 | 台達電 |
| 37 | 域晶光 | 玉晶光 |
| 38 | 預經光 | 玉晶光 |
| 39 | 中碳針 | 中探針 |
| 40 | 衛化科 | 蔚華科 |
| 41 | 宏傑科 | 宏捷科 |
| 42 | 合成堂 | 禾伸堂 |
| 43 | 波纖布 | 玻纖布 |
| 44 | 波仙布 | 玻纖布 |
| 45 | 類子數 | 類指數 |
| 46 | 聯貿 | 聯茂 |
| 47 | 臺耀 | 台燿 |
| 48 | 國巧 | 國喬 |
| 49 | 光搭 | 廣達 |

## 574 句與末句口徑

- 原始 SRT、Markdown 時間碼正文、timing.cues 與 timing.cue_count 均為 574。
- 依現行 builder 的 global → ep63 兩階段、各階段長字串優先規則，在記憶體套用修正後，逐一比對 574 句文字、順序、起訖時間與 Markdown／timing；全部一致。未重跑 builder、未改產物。
- 最後 cue 為第 574 句「星期五見。」：SRT `00:27:44,350 --> 00:27:45,850`；timing start=1664.35、end=1665.85。Markdown 的 `[27:44]` 是起點，標題「字幕末句 27:45」是結束秒數取整；timing.total_seconds=1666 是四捨五入，彼此不矛盾。
- needs_listening 有 78 項，對應 78 個不同 cue，編號皆在 1–574 範圍。這是已列待回聽疑點數，非所有可能 ASR 錯誤的上限。
- review_status 保持 `asr_draft`，未人工聽校；股名、數字、方向及其他疑點仍須回聽後才能當作定稿或精確引用。本輪不驗行情本身，不以播前稿覆寫實錄。

## 唯讀語意複核

- 本輪 Pi MCP threadId：`030f6547-2e22-4b93-a39b-83dbd4d7c5ff`。
- Pi 摘要：「依提供的本輪實算證據，足以選定為 asr_draft，無實質語意或邏輯疑點。」支持来源／修正一致性、尾句口徑與未聽校限制；建議以 cues 說明待回聽數。
- 採納：選定 reason 用「78 句（cues）待回聽」。Pi 僅核對所提供證據的語意與邏輯，未獨立驗 bytes，與 Codex 同模型，不構成獨立跨模型簽字。非產出方實算與選定由本輪 Codex 負責。

## 選定操作與讀回

選定前重新核對全部受保護 identity：無漂移；CLI exit=0。

```bash
node tools/select-prior-transcript.mjs ep63 \
  --path ep63/ep63-逐字稿.md \
  --sha256 c275a639bb94bf5362ba84ab63d87e08a17345334a3cb62054679ab1295484a9 \
  --reason "來源為 EP63 正式上架 Firstory 音檔 large-v3 SRT，49 條集別修正與 Codex 提案逐條同序一致且 receipt 來源／輸出 SHA 與 bytes 均吻合，review_status=asr_draft 未人工聽校，78 句（cues）待回聽。" \
  --by Codex
```

讀回命令：`node tools/select-prior-transcript.mjs ep63 --list`，exit=0。

```json
{
  "episode": "ep63",
  "generation": 1,
  "path": "ep63/ep63-逐字稿.md",
  "sha256": "c275a639bb94bf5362ba84ab63d87e08a17345334a3cb62054679ab1295484a9",
  "bytes": 29784,
  "review_status": "asr_draft",
  "pointer": {
    "path": "ep63/transcript-authority.json",
    "sha256": "29e2feb8858e0f2257b8093b8ba712a746abc85c941a14033527dbfedd4989cc",
    "bytes": 269
  }
}
```

選擇收據：`ep63/transcript-selection.g1.json`；SHA-256=`259bb8e6603e92dc5d3c81efdb3db22350543204ed2a110ac61fcf0506dbb993`；1028 bytes。Pointer 的 selection path／SHA／bytes 與此實算 identity 相同；收據 selected path／SHA／bytes、selected_by=Codex、review_status=asr_draft、reason 與 provenance 皆與本輪選定一致，review_evidence=null。

選定後重新實算受保護來源、修正表、receipt、輸出與提案：均與選定前相同。選定工具的寫入範圍經現行原碼檢視：建立選擇收據與 authority pointer（含工具自身暫存檔）；本輪另外寫本報告。未操作 registry、Notion、git 寫入或刪鎖。

圖譜核對限制：`codebase-memory` 搜尋後，coverage 回報 tools 子樹 excluded／not_tracked，因此工具行為依現行 `tools/select-prior-transcript.mjs`、`tools/lib/transcript-authority.mjs` 與 `tools/build-transcript.mjs` 原碼補查，不拿圖譜零命中當作不存在。

## EP64 交接

已定案來源為上述 generation 1 的 EP63 bytes。下一步由 EP64 研究既有入口讀取 authority，將這份 path／SHA／bytes／review_status 凍結入 research brief；writing 沿用凍結來源。78 個待回聽 cues 與未人工聽校限制須保留，不把本次選定稱為 human_reviewed。本次未建立 EP64 brief，也未替換任何其他集數的前集來源。

