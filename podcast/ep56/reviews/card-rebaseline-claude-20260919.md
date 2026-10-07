# EP56 未發布圖卡修正：Claude 最終來源／renderer 重簽覆核

RENDERER_REBASELINE_REVIEW: v1
REVIEWER: Claude
REVIEW_SUBJECT_SHA256: 423bcaf4fec1de68bac4e8a112020374b64becce124836ccf392eec72c33c9c9
DECISION: PASS

審核時間：2026-09-19 17:45–18:00（台北）。唯讀；除本檔外未寫任何檔、未 commit、未 push、未委派。本檔第三版：前兩版分別簽了 `4b2404…`（退化環境）與 `4b1e80…`（17:40 樹），都已作廢，理由見 §0。

## 0. subject 實算＝`423bcaf4…`；三個不同 hash 的來龍去脈要記下

正規環境（`PATH=/opt/homebrew/bin:$PATH`，ffmpeg／ffprobe／fc-scan 可用），不帶 `--review-evidence`，實跑兩次：

```
node tools/check-card-source-alignment.mjs ep56 --record --renderer-rebaseline --font-rebaseline --reason '本人確認EP56未發布；修正Q1權威、六檔及五檔開獎；已實看重出圖片與載入字型' --reviewed-by 'Codex+Claude'
RENDERER_REBASELINE_SUBJECT_SHA256=423bcaf4fec1de68bac4e8a112020374b64becce124836ccf392eec72c33c9c9
RECORD 中止：--renderer-rebaseline 必須提供恰好兩份 --review-evidence（Codex 與 Claude 各一份）。
```

兩次同值，與 Codex `card-rebaseline-codex-20260919.md`（17:54:11 版）標頭一致。本檔簽這個值。

- brief 寫的 `4b1e8004…` 是 **17:40 那棵樹**的 subject（Codex 當場實算，我在 17:47 於正規 PATH 也重現過兩次）。17:53:00–17:53:33 Codex 依 `release-final-claude.md` §3 A/C 重出圖（shot.mjs、HTML、卡④ PNG、card-data、published-calls、card-process-receipt、visual-signoff 全換），subject 隨之變成 `423bca…`。舊 hash 失效是樹真的變了，不是誰簽錯。
- 我第一次跑印的 `4b240489…` 是 **sandbox 預設 PATH 沒有 `/opt/homebrew/bin`** 的產物：`decodedHash()` 找不到 ffmpeg 退到 python3 PIL，像素 hash 兩種方法**實測完全相同**（卡① 皆 `619eb2288118503d…`），差的只是 `method` 標籤（`ffmpeg_rgba_pixels` vs `rgba_pixels`）跟著 cards 進了 `cards_sha256`。我一度據此推論「Codex 簽了 stale hash」，**那是我錯**，Codex 的 Refute 正確，我 concede。
- 非阻斷觀察（工具，另案）：decoder 退化時 subject 會**靜默**變成另一個值，輸出沒有任何 degraded 字樣。兩個審核者若都在缺 ffmpeg 的環境跑，會簽下正規環境驗不回來的 subject。建議 method ≠ `ffmpeg_rgba_pixels` 時 rebaseline 路徑 fail closed，或把 method 印在 subject 行。不影響本次簽核。

## 1. Concede／Refute（對 Codex `card-rebaseline-codex-20260919.md` 17:54 版原文）

- **Concede**：「本人直接確認EP56尚未發布」——`publication-confirmations/ep56-owner-20260919.json`：`source_type: direct_owner_reply`、`owner_words_verbatim: true`、`published: false`，原話「還沒發佈啊，不然幹嘛叫你改好」。是本人答覆，不是從「缺 published 檔」推定。
- **Concede**：「缺published檔案不代表未發布」——同意；依據是那份 owner confirmation。`published-calls.json` 現在 `published_at: null`、`published_urls: []`、`published_versions: []`，沒有假發布欄位。
- **Concede**：「原八檔frozen已保存」——`reviews/card-repair-original-20260919/frozen-calls.json` 8 檔（3034、2027 為舊 Q1）sha256 `e6bd4669…`，與 `.tmp/ep56-card-repair/before/frozen-calls.json` 同 hash；現行 `frozen-calls.json` 6 檔、`status: FROZEN — 尚未對外發布`。
- **Concede**：「MISSED_ISSUANCE不等於研究判定CASH」——card-data `q1_research_issuance.state: MISSED_ISSUANCE`、`issuance_ref: null`，`scanner_main_ranking_not_public` 明寫 3034／2027 不回填公開 Q1。HTML 與四張圖 grep CASH／現金 0 筆；奇鋐只出現在卡② 的 EP54 復盤列。
- **Concede**：「另一Claude以不同PATH缺ffmpeg算出的subject，不能直接推論Codex當時未重算」——正確，見 §0。
- **Concede**：「補data-issued-at真實9/19，Q4歷史18筆11中1平手6失準」——HTML `data-issued-at="2026-09-19"`、`published-calls.issued_at: 2026-09-19`；card-data `q4_disclosure.opened_pairs` 我自己攤平計數：18 筆，大中 1＋中 10＝11 中、平手 1、失準 6，來源 EP38–EP54 共 9 集；`historical_record` 同數；卡④ 實看有「④ 歷史 18 筆：11 中、1 平手、6 失準。」一行。
- **Refute（引用不準，不影響內容）**：`visual-signoff.json` 17:42 版 note 引用了不存在的 `release-final-claude.md`；17:53 版已改寫成「採用release-final-claude的日期與揭露修正」，而該檔此時已存在，所以這條已自行收斂，不再是 finding。留在這裡只是記錄我曾核過。

## 2. 來源核對（對 17:53 樹，全部自己算）

- `frozen-calls.json` sha256 `e8115451…` ＝ card-data `canonical_frozen_calls_sha256`：MATCH（frozen 未隨重 render 改變）。
- `published-calls.json`：6 檔（6147 頎邦／6620 漢達／3227 原相／3533 嘉澤／2472 立隆電／6274 台燿）＝ frozen 6 檔 ＝ card-data `q2_q4.stock_ids_by_quadrant`（q2:6147,6620；q3:3227,3533；q4:2472,6274）＝ 卡③、卡④。`card_html_sha256` ＝ 現行 HTML 實算 `79a75487…`：MATCH。`assets` 4 筆 sha256 對現行 PNG：4/4 MATCH。
- `forecast-contracts.json` 6 contracts（未隨重 render 改變）；`.tmp/ep56-card-repair/release-final-gate-forecast.log`（既有輸出，**不是我跑的**）：`PASS: EP56 契約覆蓋完整（6 檔 === 計分母體 6 檔）`，窗口 2026-09-21 → 2026-09-24。
- `research-mainline-shadow-settlement.json` sha256 `b1d2b621…` ＝ card-data 與 render-qa 的 `process_settlement_ref.sha256`：MATCH。`release-final-gate-rms.log`（既有輸出）`PASS research-mainline strategy episode=ep56`。
- EP54 母體：`ep54/published-calls.json` 5 檔（3017/3211/3227/3406/3105）＝ card-data `score.items` ＝ 卡② 5 列；counts 0 大中／1 中／1 失準／3 平手 ＝ 卡② score strip。
- `visual-signoff.json` 下週族群風向 scope（Codex，17:53:33）綁的 4 個 PNG sha256 ＝ 現行 4 張實算：4/4 MATCH。`card-process-receipt.json` 同 scope（17:53:32）綁 HTML `79a75487…`：MATCH。兩份 receipt 都晚於 17:53:04 的 render，順序正確。
- `check-card-qa.mjs ep56`（唯讀 gate，正規 PATH，我自己跑）：三組 HTML 全 `✅ 通用斷言與該集斷言全過`，`PASS: 所有卡面通過視覺 QA`。

## 3. 圖片核對（四張 1080×1080 逐張用眼睛看，sha256 為現行實算）

| 檔 | sha256 | 看到的 |
|---|---|---|
| 01-封面 | `0b31b0084c766460b5e41debb65164aa62c23e90601f4ffb531d161b953cd164` | 「週五兩市 67% 上漲之後／下週誰先表態？」；下週＝2026-09-21(Mon)–2026-09-24(Thu)；「下週 6 檔，埋伏 0 檔；其餘 6 檔看發動與風險」；浮水印「表態」；截至 2026-09-18(Fri)・1/4 |
| 02-上週開獎 | `2e32688ceb322647c6ae77e3cc8fb1751586b874b58ec6a0f444be9a4a6e3910` | 「上週 5 檔，這週對答案」0大中 1中 1失準 3平手；五列＝奇鋐 +5.4%（週一開盤至週五收盤，無相對值）／順達 +1.7% 落後 0.6／原相 +2.5% 領先 0.2／玉晶光 −8.3% 落後 10.6（中）／穩懋 +14.3% 領先 12.0（失準）；footer 三行；浮水印「開獎」 |
| 03-籌碼矩陣 | `9a149045c2fa05c9016efd5e0f1de90f4ed9e97a7e89c502708b4eca79c241b3` | 「下週 6 檔｜本週籌碼」①0・②2・③2・④2；六列外資／投信／週報酬／位置；底部「① 0・② 2・③ 2・④ 2」 |
| 04-排行（17:53 新版） | `0a281df682e4484ef02acaf627f5ea8fbfa492b606a81098443e4fd804c42850` | 深色頁；「埋伏格 0 檔」；① 埋伏股格內只有標題「值得埋伏」、無個股、無大框零、無虛線框；②③④ 各 2 檔；④ 格底部新增「④ 歷史 18 筆：11 中、1 平手、6 失準。」一行，未截字、未溢出格線；「2026-09-25(Fri) 中秋節休市」；浮水印「表態」 |

卡①②③ 的 sha256 與我在 17:40 樹上實看的完全相同（像素未變，只有卡④ 重出）。卡② 五筆對 card-data：順達 excess −0.6267→「落後 0.6」、原相 +0.1951→「領先 0.2」、玉晶光 −10.5861→「落後 10.6」、穩懋 +12.0015→「領先 12.0」、奇鋐 5.3763→「+5.4%」；四筆相對值反推大盤皆 ≈ +2.3 個百分點，互相一致。六個日期的星期用 `date -j` 逐一重算：09-11(Fri) 09-14(Mon) 09-18(Fri) 09-21(Mon) 09-24(Thu) 09-25(Fri)，與卡面一致。四張都沒有製作旁白、模型名、CASH、草稿浮水印（HTML 的 `data-draft="true"` 是 attribute，不渲染成畫面）。

## 4. 字型核對

- render-qa.json（17:53 版）`fonts_loaded`：Noto Serif TC／Noto Sans TC／Gloock／PlexMono／PlexMonoB 全 true，`errors: []`。
- prior receipt（2026-09-18 22:49）記的 4 個本機字型檔 Gloock-Regular／IBMPlexMono-Bold／IBMPlexMono-Regular／NotoSansTC-VariableFont_wght，逐一實算 sha256 ＝ prior：4/4 SAME。**字型檔沒變**，`--font-rebaseline` 這次不會改字型 baseline；不構成問題，但別把它寫成「字型已重簽」。
- `.tmp/ep56-card-repair/release-final-gate-card-qa.log`（17:41）的 `FAIL: 3 項視覺 QA 不合格` 全是 `spawnSync fc-scan ENOENT`，是 sandbox PATH 問題（跟 §0 同一根因），不是卡面問題；正規 PATH 重跑 PASS（§2 末條）。

## 5. renderer 重簽的 before／after

- before：`下週族群風向/shot.mjs:55682614…`（prior receipt，09-18）；after：`96b5597c…`（現行，17:53:00）。affected role 為 friday_carousel（該 role 綁 biaotai-scan.json＋market-pack.json，兩者 mtime 09-18 未動）。
- 未觸碰的兩個系列（上週大小事開獎、每週台股大小事）PNG／HTML／card-data mtime 皆停在 09-18，visual-signoff 對應筆未變。
- 本檔落檔前最後一次 `find ep56 -newer` 檢查（17:56）：subject 相關檔案在 17:53:33 之後沒有再變動。

## 6. 結論

- 來源一致：PASS。四張圖 vs HTML vs card-data vs frozen／forecast／published：無不一致。
- 未發布事實：以 owner 直接答覆為據，PASS；沒有 false publication。
- Q1 空格：MISSED_ISSUANCE 如實呈現，不是研究空手也不是 CASH，PASS。Q4 歷史揭露 18 筆數字與 opened_pairs 攤平計數相符，PASS。
- 本檔簽的 PASS 只涵蓋本次 renderer／來源／四張圖／字型未變；不宣稱全 EP 後製完成、不宣稱研究策略成功、不宣稱已公開。`--record` 寫 receipt 那步我沒做（brief 限唯讀），請在 **含 `/opt/homebrew/bin` 的 PATH** 下帶兩份 evidence 執行；另有平行 brief（`final-two-fixes-brief.md`）要求另一 Claude 寫 `card-rebaseline-claude-final-20260919.md`，工具只收恰好兩份 evidence，執行者擇一 Claude 檔即可，兩份簽的都應是 `423bca…`。
