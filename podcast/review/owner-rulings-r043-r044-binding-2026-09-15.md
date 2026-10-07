# R043／R044 裁決綁定驗收

日期：2026-09-15（Tue）。Code 接收 Cowork 工單，使用真實裁決原件及既有 builder／checker 實跑。

## 結論與範圍

四種隔離 brief 均 PASS：週三 research、週三 writing、週五 research、週五 writing。每種都驗證 required_inputs 的 owner_rulings 路徑、SHA、bytes，並驗證缺檔與內容漂移會判紅。

正式 ep55/ 尚不存在，本次沒有提前建號或產製正式 brief。現行 builder 對 EP55 起動態計算裁決檔 SHA；正式產製時會讀當時原件。本次驗的是同一條 builder／checker 在隔離市場 fixture 中綁定當版原件，不宣稱 9/16 自然排程已成功。

實際原件：`decisions/owner-rulings.jsonl`，42 列，28389 bytes。

```text
sha256 7cb07362f2b5c22bf9eb2676c7a9a6c59c5fdd8bc3ac1c71e9b3f1d280ea1034
前40列 512a5aa19bf1d10c58a6722376161de1d054409e60334750beb9a9013b5614bc
前41列 194e2888d04db58adce1635de43ff13f575029ed0c7f37c662a2e3ddc5d533f8
```

前40／41列與 Cowork 收據一致。本次不改裁決檔；消費期間不得改已綁原件，新裁示先放當集 review，下一輪再綁。

## 歸屬與更正理解

- R043 記錄本人對 AI 盤中速評的編輯品味，不把範例當本人說過的話，也不據此新增詞庫 B 區「他的詞」。影響論證組織，不作口吻樣本。
- R044 是 R043 的部分更正：原話、範例、歸屬限制與破折號處理仍沿用；四拍是允許，非要求。換主詞須有可查證證據，缺證據時直述。
- 既有注入讀序已區分 owner_words 與 operationalized，要求保留未被更正內容並沿更正鏈讀取；本輪不另加重複規則或更改產品碼。

## 三支 checker 核對

| 入口 | 實際檢查內容 | R043 四拍必過項 |
| --- | --- | --- |
| writing check：`tools/check-cowork-staged.mjs` | 三段契約、標題、自審 SHA／anchor、口吻與純口吻修訂事實比對；下游 `lib/cowork-editorial-review.mjs` 的四問是 promise／sequence／listener／delivery | 無 |
| `tools/check-cowork-style.mjs` → `lib/cowork-style.mjs` | 既有禁詞、粗體、破折號與口播免責；密度只列 review，對比句只供檢視 | 無 |
| `tools/check-ep-deliverables.mjs` | 交付檔、集型段落、固定招呼及收尾、描述、卡片與短影音標記等完整性 | 無 |

另查 `lib/public-style-rules.mjs`。上述六檔搜尋 `R043|R044|四拍|反共識|橫向對照|換主詞|counter.consensus|four.beat` 無命中，並閱讀實際 validator／helper 核對，非僅靠字串搜尋下結論。

不新增「必須反共識／橫向對照／換主詞」斷言，也不新增四拍計數器或密度門檻。四拍留給 Cowork 按證據選用、自審敘述；原件已隨 required_inputs 交付。沒有需要交本人裁示的新增機械檢查提案。

## 實跑指令與原始輸出

工作目錄：專案根 `/Users/chenkuichen/app/test`。

```sh
OWNER_RULINGS_RECEIPT_OUT=/Users/chenkuichen/app/test/docs/self-media/podcast/review/owner-rulings-r043-r044-binding-2026-09-15.json node --test docs/self-media/podcast/tools/build-cowork-brief.test.mjs docs/self-media/podcast/tools/check-cowork-brief.test.mjs
```

四筆 `OWNER_RULINGS_BINDING_PASS` 原始 receipt 完整保存於同名 JSON，四筆均：

```json
{"role":"owner_rulings","path":"decisions/owner-rulings.jsonl","sha256":"7cb07362f2b5c22bf9eb2676c7a9a6c59c5fdd8bc3ac1c71e9b3f1d280ea1034","bytes":28389,"producer_lane":"none","checker_ok":true,"missing_blocked":true,"drift_blocked":true}
```

```text
ℹ tests 163
ℹ pass 163
ℹ fail 0
exit=0
```

```sh
node --test docs/self-media/podcast/tools/check-cowork-staged.test.mjs docs/self-media/podcast/tools/check-ep-deliverables.test.mjs docs/self-media/podcast/tools/cowork-style.test.mjs
```

```text
ℹ tests 49
ℹ suites 0
ℹ pass 49
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
exit=0
```

測試證明綁定及現行程式驗收行為；不代表模型必然理解四拍，也不代表正式供料、排程、寫稿或 Notion 已完成。

## 變更與未變更

本次僅新增本報告、同名 JSON 收據，並在既有 followup 加入口。builder、checker、裁決原件、詞庫皆未修改。舊40列綁定收據保留為當時紀錄，不覆寫歷史證據。

不改排程、registry、raw／witness、持倉、EP54 或已錄作品；不提前建立 EP55。C 熟化研究包仍等待 2026-09-16 首次無人值守實際執行證據。
