# C02b-R1 Cloud bounded source-trust fix report

## Baseline、原件與界線

* 開工先讀 `AGENTS.md`、repo `README.md`／`INDEX.md`／`podcast/INDEX.md`，並核得 HEAD exact `eb548e9305e87612b87a35d99bec6f0faa5903ea`；未 checkout 或替換 branch。
* 指定 seed `cloud/C02b-diff-20261023T052516Z.stdout` 為 57,985 bytes、SHA-256 `b38459589658d970ff0d9da5508c6fb1b9a5edeeb36cf233fb0a27bbc50029a9`。原七檔尚未全在 base；`git apply --check` exit 0 後只套一次。
* 當次原件重新由 `closure-authority-audit.json` 的 base64 bytes 計算：TWSE PDF `07cdb8663b36ad6a89f4568fd653f6bdb8c2699af60781187c1d8e77279cbd5f`（113,085 bytes）、TWSE native extraction UTF-8 `7aa1cf01b845b86910d4e391e50578bf5871250261263ea97f037951d2f453f7`（363 bytes）、TPEx detail JSON `5f4f06dbe27a1bf5c4cf8731dda35ad29e15a1338e8cf3e23cef15f53d0bc220`（703 bytes）。沒有連外補行情或公告。
* annual 真 bytes 使用既有 fixture `podcast/tools/fixtures/research-mainline/twse-holiday-schedule-2026.json`，SHA-256 `7644c1a8af784c09f54670fd7413f536b13eb76c54d658058e8873d1aee32117`；同 bytes 亦存在 EP66 packet suffix path `podcast/review/ep66-recording-2026-10-23/packet/sources/formal-native/ep66/research-mainline-trading-calendar-2026-10-23.json`。EP66 source readback 的實際檔名是 `ep66-source-readback-native-r2.json`（另有 transport），不是猜測無 suffix 的正式機路徑。
* 原 `C02b-independent-probes`、receipts、stdout/exit、preservation/reconstruction 均保留未改；三份原 native exit 0 只表示 probe 執行成功，原 actual 仍是 RED。

## 唯一一輪修正

1. manifest 現在必須具名綁 annual relative path、bytes 與 SHA，bounded regular read 後用既有 annual parser 驗 2026 年。舊 `annual_sha256` 薄證據 fail closed。
2. TPEx text 必須逐 byte 等於該 raw JSON 的 `data.content`；TWSE 必須同時命中已核 PDF SHA 與 native extraction SHA。URL、公告 ID、issuer、市場、完整合法 timestamps、日期及 `FULL_DAY` 都精確驗證，並明拒「照常開市／正常交易／公告已撤銷」。
3. reader 每次讀 generation 都 fresh 重驗 annual/raw/text/descriptor/canonical hash；adapter 以私有驗證身分只接受本程序 reader 回傳的原物件，thin、direct 及 spread forgery 均拒絕。
4. physical root 及 input/output 全路徑逐祖先 `lstat`；manifest、annual、raw、text、bundle root、previous generation、lock、target、temp 的 symlink／escape 在寫前拒絕，鎖內再驗 inputs 與 expected generation。這是此 helper 邊界，不宣稱所有 production writer 已有跨程序 fencing。
5. 依同窗兩市場原件把既有 static table 的 `2026-10-23` 映射為最後完整日 `2026-10-22`。沒有改 annual raw、沒有新增 10/23 row，也沒有把 10/26 移來；source bundle consumer 接線仍未完成。

## 原反例 expected／修後 actual

| 反例 | Expected | 修後 actual |
|---|---|---|
| official raw + arbitrary annual hex/no annual raw | 拒絕 | `MANIFEST_CONTRACT_INVALID`，且 output 不存在 |
| raw 不變、兩份 text 換成矛盾正文並自算 SHA | 拒絕 raw/text disconnect | `TWSE_NATIVE_EXTRACTION_MISMATCH`（TPEx 單獨亦由 byte equality gate 拒絕），且零 output |
| append 後 raw drift／來源全刪 | read/adapter 不得確認 | fresh read 分別丟 `SOURCE_RAW_HASH_OR_SIZE_MISMATCH`／`ENOENT`；adapter 未取得可驗物件 |
| thin self-hashed/direct/spread 物件 | 拒絕 | `CLOSURE_SOURCE_BUNDLE_INVALID` |
| input `sources` ancestor symlink 到 root 外 | 寫前拒絕 | `PATH_ANCESTOR_SYMLINK`，沒有 data/lock/temp/append，外部 bytes/inode 不變 |
| output bundle ancestor symlink 到 root 外 | 寫前拒絕 | `PATH_ANCESTOR_SYMLINK`，外部目錄仍空且無 lock |

正例以 audit 原 bytes 加上述 annual 真 bytes，走 manifest validate → append → read → adapter；相同 generation 再跑回 `READY`，generation inode 不變，五份 annual/raw/text 的 inode 與 SHA 均保持。CLI 兩個真 child process 仍只可能成功消費同 generation 或明確 `CALENDAR_SOURCE_BUSY`。

## 測試原始摘要

執行 argv：

```text
node --test --test-concurrency=1 podcast/tools/lib/closure-witness.test.mjs podcast/tools/prepare-research-mainline-calendar.test.mjs
```

exit `0`；raw TAP summary：

```text
1..14
# tests 18
# suites 0
# pass 18
# fail 0
# cancelled 0
# skipped 0
# todo 0
```

測試只碰 isolated temp fixtures／repo-local test temp；沒有 live、FinMind、formal、部署、push 或 merge。`git diff --check` 另行通過。

## 明確 remaining／rollback

本輪只修來源信任邊界與可證 static date fact，狀態仍為 **partial**：沒有完成 market-pack/intake/mainline/postclose consumer、C03 brief/source freeze pin、正式 authority 或所有 production fresh-pin fencing；exact consumer 不相容時仍應由其 owner 回 `CONTRACT_AUTHORITY_REQUIRED`。Done 不代表 EP66／formal 可發布。

Rollback 僅撤本票七檔 diff；保留 audit 原 raw、bundle history/pins、原 RED receipts 及他人改動，不清 budget/nonce/lock、不改合法截止。
