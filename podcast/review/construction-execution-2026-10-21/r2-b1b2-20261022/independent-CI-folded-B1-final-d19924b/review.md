# 獨立審查：Pi B1 的定點修正（folded 內容中的 tab 一律拒收）

## 判定：ACCEPT_NARROW_CI_FOLDED_STEP_NAME_FINAL

- **blocking：無。**
- **審查者**：session `014ssXXWA8Muu1wDgc3uyMPS`，承接自己 3924a12 對 cb3df80／724235d8 的 source-only ACCEPT。
- **作者**：session `0129…`。
- **commit**：`14794cb90e852c1c58fe949eeeb270c9b1ac440b`，branch `claude/p3-b3-r2-native-source-0tu08o`，以唯讀 fetch 取得；parent 依序為 `426bae4`、`cb3df80`。
- **這份判定不代表以下事項**：不是 operator-release，也不是 Native、Stage 或 Formal 的接受；不代表已 repin，也不是 CI6。

## Exact bytes

| 檔案 | cb3（724 版） | correction |
|---|---|---|
| `native_trust.py` | `724235d8…` | **`daaf57be80b595b293b4875fbdc55dc84367304935a948fc94c9aadc0daea6c9`** |
| `test_native_trust.py` | `d71158c6…` | **`08c2e9c02eb85e68f43d438f2abe6f1363374175a0829ffb698c5c08ef5fcd52`** |

- `correction-SHA256SUMS` 共 11 行，以 `sha256sum -c` 核對全部 OK。
- cb3 原有的 `before/`、`after/`、舊 logs 的 bytes 不變（`724235d8…`、`d71158c6…`、`a8ab7605…`、`2acf7986…`）。
- cb3 到 14794 之間，除了新增的檔案，唯一的修改是 README。

## Spec 與 Quality

1. **只有這一個 condition**：在 `_folded_plain` 中，把 `line[column] != "\t"` 改成 `"\t" not in line`。我自己的 diff 與 `cb3-to-correction.patch` 相同：trust 只改 1 行，test 新增 2 行。
2. **只會更嚴格**：
   - 新的條件成立時（整行沒有 tab），舊的條件必然也成立，所以可接受的輸入只會變少；
   - 對不含 tab 的輸入，取值路徑（`line[indent:]` 與 `" ".join`）完全沒動，因此 literal 名稱、step 順序、內容中的多個 space 與 `#` 都不變；
   - 拒收時仍是同一個 `_need`，原因碼仍為 `CI_WORKFLOW_FOLDED_DIALECT`。
3. **兩個新 subtest**，加在既有的 `test_unsupported_folded_shapes_refuse`：
   - `inner tab first content line`：`a\tb` 接著 `c`；
   - `inner tab continuation line`：`a` 接著 `b\tc`。
   - 這兩例都精確對應 Pi 指出、Root 已在 724 上重現的接受路徑。舊碼會接受，所以這兩個 subtest 在舊碼上會 RED。
   - 作者的 `two-counterexamples-after.log` 寫出兩者都是 `REFUSED CI_WORKFLOW_FOLDED_DIALECT`，positive 仍是 `'echo  a b  #c'`。
   - 方法數仍是 56；原 51 個方法與其他所有 assertion 都不變。
4. **raw**（作者在新私有目錄 `/tmp/p3-folded-B1-QktJn0` 執行：3.13.16、Node 22、1001:1002、groups 為空、caps 全 0、NNP 1、umask 0022；run tree 中兩檔的 sha 等於 correction）：
   - targeted 5：exit 0，5 OK；
   - full：exit 0，**56 OK**；
   - 兩個反例：exit 0。
   - 依指示，我**沒有**重跑 56 或任何長 suite，以上只做原件核對。
5. **CI5 影響**：frozen 3a2 的兩個 workflow 都沒有任何 tab（我用 git show 加 `grep -c $'\t'`，兩者都是 0），所以這個修正不會改變 CI5 的解析結果。724 版原本的 20 Ref replay（Root 的，與我在 3924 的重跑）照樣有效，但它**不能**代替 Root 對 daaf 新原件的 replay，也不能代替 CI6。
6. **README（426、147）**：
   - 補記了未保留的早期 raw：第一次 56 suite 的 7 個環境 error 與 in-memory replay，明寫「不是 raw，不是證據」；
   - 寫明這是窄 dialect 的拒收，**不是**宣稱 YAML 標準禁止內容中的 tab。
   - 兩段都如實，沒有冒充證據。

## Minor（非 blocking）

- **m1**：tab 拒收之後，條件中 `line == line.rstrip(" \t")` 的 `\t` 部分已經多餘。不影響行為，可以保留。
- **m2**：README 已說明，縮排位置不深於 key 的只含 tab 的行，仍被當作 block 結束。之後由 step 名稱的 exact 比對拒收，屬 fail-closed，不是 parser 的直接拒收。這沿用 cb3 的行為，不在本 delta 範圍內。
- **m3**：我先前報告中的 m1（replay 腳本寫死路徑）、m2（header regex 只接受 space）仍維持原判，同樣 non-blocking。

## 仍未完成

- Root 對 daaf 新原件做 replay；
- exact apply；
- repin `NATIVE-SOURCE.json` 與 runtime507（trust 目前仍以 `a8ab7605…` 被 pin）；
- freeze；
- 新 source 的同樹完整 CI6；
- 之後 native、Gate、Stage、operator-release 各自的 gate。

## 範圍

- 只做靜態 delta 審查，以及 git 原件的 sha 核對。
- 沒有跑 56 或長 suite，沒有改 code，沒有動 VM、CI 或 metadata。
- 唯一的寫入是本報告。
