# C02b 唯一 R1 獨立複核：REJECT

## Subject 與來源保全

- Dispatch subject：task_e_6adaf488f7b883239c48d8936d544d27；base `eb548e9305e87612b87a35d99bec6f0faa5903ea`。本輪未連 Cloud 查 task；使用 root 回收原件，不把 READY 當驗收。
- Main full diff：`podcast/review/system-completion-2026-10-23/cloud/C02b-R1-diff-20261023T055119Z.stdout`，實算 SHA256 `e775300dcfb52a02bc7a2b292abc7c337b465a6cdd5ee7837d5222edb5a84a1d`。
- 被審 source root：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023`。
- 依該 root 的 `podcast/review/system-completion-2026-10-23/cloud/C02b-R1-recovery.json` 逐一核七檔 bytes/SHA，前後完全一致；`source-before.json`、`source-after.json` 留完整證據。
- `podcast/tools/lib/closure-witness.mjs`：`94f31ab2aeeb5ddd39711fe24e48e5899291789dff376fe92c4a563030de2bc9`。
- `podcast/tools/prepare-research-mainline-calendar.mjs`：`4763638b7e078c9541794cba36d3648ca71bd8e13f8f6fd3f1665cb02d629850`。
- `podcast/tools/lib/market-closure.mjs`：`b04f8e315ecb1928f2023fd356b493f6e665a5ca53946a9d1a3b03a8d128f412`。
- 原獨立 probes 的 preservation.json 所列 14 原件 SHA 全部重核相符；沒有覆寫或重跑舊 fixture。
- 為讓真 CLI 的 import.meta.dirname ROOT 只指向 tmp，精確複製 CLI 及 import dependency closure 共 91 source 檔，不建完整 worktree、不改 source、不跑作者 suite/full CI。`copied-source-shas.json` 保留每檔 SHA，最後亦核原 source 91 檔未變。
- 官方 TWSE PDF/TPEx JSON raw 都由 audit decode 並核原 hash；TWSE text 使用 audit exact UTF-8。annual 使用 EP66 packet 3774 bytes 真 raw，SHA `7644c1a8af784c09f54670fd7413f536b13eb76c54d658058e8873d1aee32117`，不是作者 annual fixture，也不是 selfdeclared hex。

## 命令、native exits 與結果分層

cwd 為 main P3；Node `v24.13.1`。

```sh
python3 /tmp/C02b-R1-pi-review-xvLiLC6w/setup.py
node /tmp/C02b-R1-pi-review-xvLiLC6w/review.mjs 1
node /tmp/C02b-R1-pi-review-xvLiLC6w/review.mjs 2
```

setup exit 0；group 1 **exit 1（有被測反例穿透）**；group 2 exit 0（逐條真 return/檔案結果 assertions 均符合預期，不只判斷程序 exit）。只有兩組，所有子案例、真 CLI argv/exit/stdout/stderr、input SHA/inode、前後檔案與 mutation 都在 `group-1.json`、`group-2.json`。腳本為本輪隔離 fixture，不是作者 suite。

### 第一組：原三信任邊界與同邊界反證

- 兩市場分別以保持關鍵字但日期否定/撤銷的 text 自算 SHA：TWSE 回 `TWSE_NATIVE_EXTRACTION_MISMATCH`，TPEx 回 `TPEX_RAW_TEXT_MISMATCH`，零檔案 mutation。不是靠泛用關鍵字 parser 正確理解否定，而是固定當次可信 raw/text 關係已先拒絕替換。
- annual 只有任意 64hex、缺檔、bytes drift 均拒絕，零 output mutation。
- 成功 bundle 產生後，逐一針對 TWSE raw/text、TPEx raw/text、annual 共五個 refs 各做 drift 與 delete；真 reader 每次都拒絕，零讀取 mutation。證明 reader 重開 allrefs，不只是重算薄 bundle SHA。
- 自算 SHA thin bundle、direct thin adapter、spread verified object 均拒絕。
- input ancestor、output 三層祖先、dangling target、dangling lock symlink 均在 append output 前回 `PATH_ANCESTOR_SYMLINK`；root/外部目錄都未被被測呼叫改寫。
- **剩餘穿透：mutable branded reader object**，見下一節。這不是檔案 race，也不依賴未做的跨 consumer fencing。

### 第二組：真 CLI、合法競爭、既有 static consumer

- CLI 實際形式（每個實例完整 argv 在 JSON）：
  `node --require <tmp>/deny-io.cjs <tmp>/sandbox/podcast/tools/prepare-research-mainline-calendar.mjs --closure-manifest cases/<case>/cli-manifest.json --expected-sha256 <actual-manifest-SHA> --bundle-root cases/<case>/bundles`。
- 真官方原件＋EP66 annual：native exit 0、return `WRITTEN`，確有新 generation file；重讀檔 SHA = generation，真 reader＋adapter 同 generation 接受。這是 source fixture 正向，不是 formal 正向。
- 分別缺 TWSE、缺 TPEx、半日、兩市場日期衝突、撤銷 text、否定日期 text、同官方 host 但錯 exact URL、descriptor 冒官方但 raw 自造並自算 SHA：各 native exit 2，具名拒絕，fixture 零 mutation。撤銷/否定先在 raw→text binding 被拒絕，不誇稱能辨識任意未受信公告。
- 真 CLI bundle output 三層 ancestor symlink：各 exit 2，外部目錄無寫入。
- 另對真 legacy CLI `--write`，以 packet registry/index 與 immutable policy/authority 的逐 byte copies、固定 fixture time `2026-10-23T17:00:00+08:00`，令 EP66 祖先指向外部：exit 2，`symlink rejected: ep66/research-mainline-shadow-issuance.json`；在 inspect 階段已拒絕，沒有抵達 calendar writer。外部 calendar inode/SHA 不變。notification error path 在 tmp 產生 `data/production-notify/{log.jsonl,state.json}`，有一次 spawnSync transport 嘗試被 preload 拒絕，並非整個 sandbox 零 mutation，也沒有送達通知。不能拿此案例聲稱動態 race/每個 legacy writer 邊界都已證明。
- 兩個獨立 Node OS processes 對同合法 input：實測一方 exit 0/WRITTEN，另一方 exit 2/CALENDAR_SOURCE_BUSY；只有一份 generation JSON，實際 hash 與檔名一致。後續同 input 真 CLI exit 0/READY，全部 fixture inode/SHA 不變。不是 production append/pin/issue barrier 測試。
- 真既有 `buildPostcloseDelta` 以 packet 的 preclose/market pack/sector board 原件及 receipts 讀回：before/after 都 `2026-10-22(Thu)`，new_sessions/rows 空；將當次 pack as_of 偽改為 10/23，真 consumer 拒絕。沒有把 provisional pack 升成 checker PASS。
- static default：10/23→10/22；9/25、9/28、10/9 原日期仍正常；普通 10/16 與 10/26 都 null。此靜態已核日期增補符合原 map 模式，可單獨窄接受；不當成 generation-aware 全 consumer 接線。
- `deny-io.cjs` 在 CLI 子程序實際 I/O 邊界拒絕 fetch/http/https/socket/child transport；只有上述 notification spawnSync 被觸發並拒絕。沒有外網、行情、模型或正式操作。

## 唯一阻擋：WeakSet 驗過身分未綁定驗過內容

Exact source：`podcast/tools/lib/closure-witness.mjs:160–164` 產生可變 object，WeakSet 永久記住該 object identity；`podcast/tools/lib/market-closure.mjs:18–20` 只驗身分與 caller 提供日期，未檢查內容是否仍是當時被驗版本。

真合法 bundle 經 reader 返回後，同一物件執行：

```js
valid.affected_date = '2026-10-26'
valid.full_day = false
valid.generation = '0'.repeat(64)
valid.sources = []
delete valid.annual
confirmedDualMarketClosure('2026-10-26', valid)
```

Expected：拒絕 changed evidence/date/scope/generation。Actual：正常 return：

```json
{"last_complete_session":null,"reason":"官方臨時全日休市","source_generation":"0000000000000000000000000000000000000000000000000000000000000000"}
```

被測呼叫檔案 mutation=false；反例是記憶體來源內容被換掉，並非 repo/source mutation。`mutated-adapter-input.json` 封存該完整輸入；SHA `5ea11b85b36d2c296179c98449073b5fbc46ab0289a861faa916948b4c990472`。沒有變更 source 或另做第二次修正。處置範圍只需由 owner 判定如何把已驗物件內容與 generation 的不可變性綁住；本輪不實作、不自動追加修正/派工。

## 驗收界線

整份 R1 **REJECT**，不是原三問題仍全未修，也不是因已明示的 remaining glue 重新拒絕。原三反例現已擋住；拒收原因是上述同一信任邊界仍可把已驗物件改成無來源新日期。

native formal、正式 authority 採用、scheduled manifest 傳參、market-pack 真 completeness checker、intake/scanner/reveal/mainline/brief/postclose 全 consumer generation pin 與 fresh fencing 仍缺。本輪未驗、未補、不可 signednative，更不能宣稱整包 C02/EP66 完成。immutable v2/v3 financial policy、Permit/SOURCE28、策略/評分/歷史發行及正式原件均未修改。
