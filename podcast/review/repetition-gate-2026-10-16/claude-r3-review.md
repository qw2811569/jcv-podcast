ACCEPT

# 同集論點重複 gate：Claude 獨立敵對複審，第 3 輪（最終輪）

- 審查者：Claude Code（Opus 5.5），獨立 session。只讀；沒呼叫模型或 subagent，沒改 code、test、fixture 或其他收據，只寫這個檔。
- 環境：physical cwd `/home/chenkuichen/app/jcv-podcast.worktrees/repetition-gate-20261016`，host `jcv-code-dev`（開發機），HEAD `e4c9d2c4e6415bcee0a9abd3536824b01eb60d32`。shared-context check PASS（revision 43，state SHA `3318efad…22b1`）。沒連正式機、沒部署，EP64 原件沒動。
- 來源綁定：`source-r3.json`（檔案本身 SHA256 `196b960a607dd597397caabe592160b4981af676f68390ad91cb3c966fe9a62f`）列 15 檔，開審與收尾各核一次，全部相符、沒有漂移。跟 r2 相比只改 4 檔：`editorial-method.md`、`lib/script-repetition.mjs`、`check-recording-ready.test.mjs`、`lib/script-repetition-adversarial.test.mjs`。其餘 11 檔 SHA 與 r2 相同，brief／author／staged／錄前出口接線沿用前輪確認。
- fixture provenance：5 份 fixture 的 SHA 和 `provenance.json` 相符，主 checkout 5 份來源原件的 SHA 也仍相符（EP64 原件未被改動）。

## 結論

r2 的必修全部修好，而且我實跑確認過。錄音出口的 EP64 測試現在照原件分散結構（39／41／97／101），仍斷言必須 BLOCKED，沒有改成容許 READY。短引和比較的 r2 反例全部得到正確結果，P2-3 的文件也照實寫進限制。這輪沒找到違反已承諾範圍的新缺陷，只有 4 項 P3，列在下面，不擋。

這是程式 gate 的 ACCEPT，不是內容 ACCEPT：它只保證「整段近似抄寫」與「同主體＋價格要求低詞表」兩條機械檢查照文件運作，不代表全稿沒有語意重複。

## 實跑

- `node --test podcast/tools/lib/script-repetition*.test.mjs podcast/tools/check-script-repetition.test.mjs`：21 過、0 敗，exit 0。
- `node --test --test-name-pattern 'EP64 組裝便宜|writing staged 對 EP64' podcast/tools/check-recording-ready.test.mjs podcast/tools/check-cowork-staged.test.mjs`：2 過、0 敗，exit 0。r2 的 P1-1（錄音出口那條轉紅）已解除。
- 鎖定／交付／告警三條流程（`程序外見證|manual delivery CLI shares|同一次殘鎖的手機則數`）在當版 code 重跑：6 過、0 敗。
- CLI 掃 fixture：EP64 exit 1，「組裝」命中第 19、39、49、97 行，「鴻海」「緯創」命中第 39、97 行；EP41、EP61、EP62、EP63 都是 exit 0。
- 修正版 EP64（只在記憶體拿掉 19、39、49 行，保留 97–101 與 114 行）：PASS。只拿掉 19、49、留下 39 行：照樣在 39、97 行擋下。和 `corrected-ep64-scan.json` 一致。
- 子集對照：`[39,41,97,101]` BLOCK；`[39,97,101]` PASS；`[97,99,101,114]` PASS。所以測試裡的第 41 行真的是在中間換了主體（原件「先對上禮拜的每週台股大小事」），不是靠拼湊才擋住。
- 主 checkout 的 EP30–63 歷史稿（draft 與 staged，共 35 份）唯讀掃描：0 份被擋。
- 收據：`final-targeted-tests.log` 282／282、`.exit=0`；`final-author-regression.log` 82／82、`.exit=0`；`lock-regression-green.log` 6／6、`.exit=0`。`r2-fixes-red.log` 時間早於 lib 修改，失敗的正是兩條新反例測試；`r2-fixes-green.log` 和 `final-targeted-tests.log` 都晚於最後一次 source 修改。

## r2 必修對帳

### P1-1 錄音出口測試：已修

`check-recording-ready.test.mjs` 新測試用原件第 39、41、97、101 行接成 draft，保留中間轉題；斷言 `status === 1`、輸出含 `SCRIPT_REPETITION` 與鴻海／緯創。我實跑通過。沒有放寬成允許 READY。

### P2-1 短引：已修

- 指向詞已改成 r2 建議的收斂版本，裸「前面」「回到」不再算短引。
- 短引句子含「因為」「理由」就不算短引；「原因」只有在指向後段的預告片語裡才能保留（例如「後面我會把原因講清楚」），片語外出現「原因」照樣算完整說明。
- r2 全部反例重跑：「第二段細講」「第二段就來講」「第三段再講」「後面我會把原因講清楚」「答案放第二段講」「等第二段開獎來講」6 種預告都 PASS；「排在材料前面，因為…」「股價回到上車站下面…因為…」都 BLOCK。
- 我另外補的反例也正確：「後面講原因就是本益比只有十六倍」BLOCK（片語外仍有原因）；「原因是本益比只有十六倍，第二段再講」BLOCK；預告加結尾回扣共兩次短引 BLOCK，和 canonical「最多一次」一致。

### P2-2 比較：已修

- 比較詞排除「本益比、對比、比重、比例」等。「鴻海本益比十六倍，比台達電便宜很多」接「緯創十五倍，也比台達電便宜」PASS，不再誤指台達電。
- 群組版「組裝廠比載板廠便宜」接「散熱股也比載板廠便宜」PASS，不再誤指載板。
- 左邊照樣抓得到：兩處都講鴻海比台達電便宜時 BLOCK 鴻海；「鴻海十六倍，比組裝同業便宜」接另一處鴻海本益比偏低，BLOCK 鴻海、不把組裝算進去；群組列舉「本益比偏低的組裝，鴻海跟緯創」照樣抓到三個主體。

### P2-3 文件：已修，沒擴大機械範圍

`editorial-method.md` 已寫明：連續同主體的重述，不論用詞是否相同，只有整段近似抄寫才由機械攔截，其餘交內容互審。裸群組只配「便宜」、沒有股／族群／廠或估值線索時不完整涵蓋，也寫進限制。「組裝比較便宜，排在材料前面」接「組裝比較便宜，所以新錢先看它」實測 PASS，和文件寫的已知漏洞一致。report 也列出 P3 的跨句泛稱、一般詞公司、日期未正規化、沒有 EP 起始門檻，沒有冒稱已解決。

## P3（不擋，交批次 owner 參考）

1. **「比起」被排除，比較對象又被算成主體。** 這是我 r2 建議的 regex 本身太寬：`(?![較重例率方起])` 連「比起」也排除了。反例：「鴻海比起台達電便宜很多。」換一個 heading 接「緯創比起台達電也便宜。」結果 BLOCK「台達電」。這會擋（不會放行），只是錯誤訊息指錯對象、可能多跑一輪改稿。最小修法：lookahead 拿掉「起」，改成 `(?![較重例率方])`。「相比起來」已經被前面的「相」擋住。我在 scratchpad 副本試過：這個反例變 PASS，原有反例結果不變，EP64 仍 exit 1，EP41、EP61–63 仍 exit 0。副本裡 dependency 那條測試失敗，是因為副本沒放 staged checker，跟這個修法無關。
2. **「比 X 便宜的是 Y」主體在右邊，會漏抓。** 反例：「比台達電便宜的是鴻海，本益比十六倍左右。」換一個 heading 再接一段完整的鴻海便宜說明，結果 PASS。原因是比較詞左邊是空的，前文又沒有主體，所以只取左邊就什麼都沒取到。這是會放行的漏洞，但句型少見，也屬於文件已說明的「詞表外改寫沒有完整保障」。建議把它寫進未覆蓋清單；要修的話，左邊空、右邊有「的是／就是＋主體」時，取「是」後面的主體。
3. **收據時間：** `lock-regression-green.log`（20:58）早於 r3 的 lib 修改（21:15），所以嚴格說它綁的是前一版。r3 只改 regex，沒動名稱表的載入方式，我也在當版 code 重跑了這 6 項，全過，所以結論不變。之後批次整合時，建議用最終版重產一次這份收據。
4. **措辭：** report 的〈擴大測試的後續發現（尚待收斂）〉標題還寫「尚待收斂」，內文卻已經說 282 項全過。建議改成已收斂，或移進〈第二輪修正對帳〉。

## 界線

- 本審只涵蓋 `source-r3.json` 列的 15 檔，以及我實際測過的反例。不是語意全覆蓋，也不是內容 ACCEPT。EP58 的反覆觀察、EP64 第 33／60／109 行的改判門檻，仍然沒有自動擋，report 也沒說它們 PASS 代表品質好。
- 沒跑完整 npm。完整 npm 只有 r1 快照（Node 4400 項／4030 過／370 敗，Python 221 項／5 errors），report 照實保留，沒有宣稱全綠；`r2-targeted-tests.log`（279／280）和 `targeted-p2-env-attempt.log`（環境錯指 P2）都沒有被當成綠燈。
- 部署：批次 owner 必須把 `lib/script-repetition.mjs`、`check-script-repetition.mjs`、`data/stock-names.json` 列進 runtime manifest，重 pin 後做十 lane verify-only。漏列 lib 的後果比漏列名稱表嚴重：所有 import 它的 lane 會在載入時當掉。這輪不部署，也沒驗正式機。
- scratchpad 的修法驗證只證明 P3-1 的最小修法可行，不能代替主責實修、實跑。
