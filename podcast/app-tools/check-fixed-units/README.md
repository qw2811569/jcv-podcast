# 固定單元核對工具 1.0.1

用途：交稿前在 app 容器檢查 `broadcast-script.md`，當場列出每個固定單元的正文位置與具名缺段警告。只用 Python 標準函式庫，沒有 requirements.txt；不連網、不讀密鑰、不寫 Drive／Notion。

權威只有 `podcast/tools/episode-types.json` 的 `types[slot].fixed_units`。原三段 `segment_roles` 與正式錄前／內容 gates 保留。此工具只核段落存在，不驗數字、逐項事件回收、投資判斷或錄音資格；沒有取代 `lib/friday-fixed-units.mjs` 的母體／marker／四類行事曆檢查。程式與既有 START-HERE 共讀同份 JSON，沒有第二份手抄名單。

## 輸入與執行

開發端先執行 `python3 podcast/tools/package-fixed-units.py --out <新目錄>`，取得已提交的工具、README、canonical JSON 原 bytes、`SHA256SUMS` 與 `bundle-manifest.json`。後者記完整來源 commit、逐檔 repo path、bytes、SHA；打包拒絕未提交差異。來源 commit 是該 manifest 的 `source_commit`，不把移動的 branch 當版本。審過後才交 `dev-channel/tools/check-fixed-units/`；本票不寫 Drive。

app 將整包下載到同一目錄，核 SHA 後執行：

```sh
sha256sum -c SHA256SUMS
python3 -I check-fixed-units-v1.0.1.py --slot fri --contract episode-types.json broadcast-script.md > fixed-units.json
```

週三改 `--slot wed`。輸出 JSON 的 `units` 逐項列 `present`、原句與行號；`missing`、`warnings` 是需先告知本人的單元。exit 0＝均找到對應正文，1＝有缺段警告，2＝用法／輸入錯誤。結果可隨候選稿留在 app 容器，candidate-review 引用對應原句與缺口，不把 exit 0 稱作可錄或 PASS。

## 已知限制與驗證

標題下必須有實際正文；H1 集名、HTML 註解、引用表、fenced code、待補文字與只列標題不算。持倉簡句可辨識。EP68 r3 的大小事融在正文，因此兼用 canonical 設定的段落線索，限定在開獎／下週排序等對應章節，輸出 matched_by=paragraph_clues 與原句供人工核對；換寫法可能需人工核對，沒有證據時保持警告，不猜別名。真資料 fixtures：EP68 r3、EP70 r4、EP69 r2，來源 ID／SHA 在 fixtures/fixed-units/provenance.json。EP70 r4 應缺「大小事後來呢」「每週台股大小事」，EP68 r3／EP69 r2 無誤報；另驗只提名稱、空標題、來源表與註解的反例。每次新版另開版本檔名，不覆蓋已交舊版。
