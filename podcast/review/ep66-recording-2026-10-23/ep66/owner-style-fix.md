# EP66 U29-F1／F2 同點修正（Claude 主筆）

U29 文字票唯一一次同點修正。root 逐差分核對 U29 的 33 處自然用語後，只有下列兩個 required fixes；其他 U29 正文逐字保留。不是新的完整稿、不新研究、不新獨立文案審、不開工程 I3、不重設 formal r0／r1 或 usage。

- Before：`835bc4bf56e020302ac608d30225181a14b02fa5`（remote branch `claude/ep66-broadcast-script-elthr7`，已 fetch 核 full SHA；父 commit `4487b6f3322eea55220fef8165021943e3468c04`）。
- 本人 U29 原話：「剛剛這個repo無預警斷線，繼續原本的作業外，我剛剛有在你別的對話說我討厭英文直譯過來的文案 像是新錢 ep66的稿子優化一下」

## 兩句差分

### F1（MD 第 19 行／TXT 第 15 行）

- 原：出貨量變大、毛利率還往上，對做伺服器整機的生意是好消息。
- 新：營收預估調高、毛利率也往上修，對做伺服器整機的生意是好消息。
- 理由：已驗的是美超微本季營收初估高於原財測、毛利率初估也提高；營收上修不能推出實際出貨量變多。後半句與 TXT 13 的區間、日期、公司、未經會計師查核定性不動。

### F2（MD 第 71 行／TXT 第 63 行）

- 原：整櫃的單價高，良率、安裝、保固跟售後服務的成本也跟著變高，營收先出來，毛利不一定跟著出來。
- 新：整櫃的單價高，還得顧良率，也要負擔安裝、保固和售後服務的成本。營收先出來，毛利不一定跟著出來。
- 理由：良率是表現，不是名為良率的成本；新句只說要負擔這些成本，不斷定已普遍升高。前句「就算拿到訂單，量產也有成本。」與後句「所以我不會拿整個 AI 機房要砸多少錢，去推算電源廠分得到多少營收……」保留。

## Pins

| 檔案 | before bytes／SHA-256 | after bytes／SHA-256 |
|---|---|---|
| broadcast-script.md | 11,069／`1cd90144639229bdb879ffc116931a345cc626b26b5804f03e5ed644743fef3e` | 11,081／`46a5eef915d8669195808f20f930e8202029248970259f666d706967dfa2a540` |
| EP66-口播稿.txt | 10,596／`f32cbcf9be333bb9d08b5b1df1b5c834e4b95a5c312a1629641b48b9db43062b` | 10,608／`c094f27be3dd4d8db6bef2abdd312db28bf2bde3179fc2f4aadfcca789da7202` |
| candidate-review.md | 28,802／`735c61bd7e6de00c68e6b8a830e23306927e28341d0df92ccdf5817ac3ac632f` | 34,201／`fb62e9f54e2d1a6470e0e149cc5748fbaef2ddebc1228c04ddd1ed6fcedb16f1`（前 28,802 bytes 與 before 相同，只追加第 11 節） |

TXT 由 `author-result.json` 既有 formatter 從 MD 重產（非手改）。原 `owner-style-result.json`／`owner-style-changes.md`、`author-result.json`、`repair-result.json`、`integration-I2-result.json`、`sources.json`、`title-and-description.md`、`recording-guide.md` 全部不改。argv／stdout／stderr／exit 見 `owner-style-fix-result.json`。

## 未驗（具名）

- 新 U29 自動 matcher 未在本票跑（root 另票）；工具 PASS 不代表語意未動，兩句語意由主筆通讀負責。
- 未跑 full CI、npm install、ASR、音檔、網路、FinMind、模型、子審、Notion、VM、`check-recording-ready.mjs`。
- TXT 11「組裝廠出貨變多，有沒有真的多賺到錢」是待驗問題句，不在 root 列的兩個 required fixes 內，原樣保留，未另行判斷。
- 本人尚未讀過／採用；未錄、未發布；formal 與 system recording-ready 皆為 false；先前具名來源與 formal GAP 全留。
