# C11 R4 root adoption：準備完成，待真 Pi final gate

**本目錄只有採用準備，尚未接受 source、尚未 apply／commit。** 原5100 R4覆核由root唯一call；準備時cell609尚待真final。這裡不建立 `root-native-gate.json`，也沒有 `root-decision.json`／`apply-attempt.json`。舊R3 native REJECT與後續MCP isError:true原件不能拿來當R4成功。

Root固定expected HEAD：`971691f800e2b5c4cb8dc481cc950674c3032e4b`。作者accepted base仍e498；只採受審完整四path delta，不把candidate整樹checkout回e498、不回退C04/C14/S1或他人dirty。

- 原candidate own422件，共1,355,831 B，已同relative paths複製到本root的 `C11-Pixel-R4/`。另附原manifest76,280 B／SHA256 `dac5a668b0ef55c81b025e4c40c07f5fd7b8966e26fc9317e4c245e5898121d3`，不計入422。逐pin exact，原3個root controller小件保留；不同bytes碰撞會在copy前停下。
- 完整四path受審 `accepted-source-only.diff`：47,232 B／SHA256 `1c6cc697c5011ff3b9765d9b9b38590284c23b2b817f2c022ea9653448105352`，原樣保存；`git apply --check` exit0。不是只取本輪test hunk。
- checker與checkertest兩個root preimages＝971 Git blobs＝e498 accepted blobs。`lib/png-rgba-decoder.mjs`、`.test.mjs`在971/e498 tree及root實體路徑均明核不存在，包含broken symlink guard；不能覆蓋後來新增的檔。
- 四candidate disk SHA／Git blobs exact；C04九＋C14十二＋S1三，24個互斥保護source逐byte等971。採碼前後都重核；所有Git refs（含main與歷史H/E）在套用短窗前後必須不變，腳本不執行ref mutation。

`adopt-exact-cloud-delta.py` 只作AST語法檢查，**沒有執行過，連預設verify mode也未執行**。沒有寫production/index、安裝、派CI／Cloud／Pi、建WT或改未接受candidate。

真Pi final完成後，root須先固定 `C11-R4-pi-source-review/native-pi-envelope.json`、`summary.json`、`evidence-manifest.json`，再按 `native-gate-contract.json` 建立真 `root-native-gate.json`。其中必須是同5100 thread、這版四source／47,232B diff、native isError:false與真final接受；summary exact接受判定及四pins、實際review manifest pin-entry count／每entry都要核。沒有原生timestamp就填null與真root觀察時間，不補造。schema與count尚待真原件，因此本準備不填猜值、不自動授接受。

Root確認原生final與subject後，可先預設verify；明確採用才加參數：

```sh
python3 podcast/review/system-completion-2026-10-24/C11-R4-root-adoption/adopt-exact-cloud-delta.py
python3 podcast/review/system-completion-2026-10-24/C11-R4-root-adoption/adopt-exact-cloud-delta.py --apply-reviewed-source
```

兩種模式都要求真native gate，pending會停止，且不留apply attempt。採用模式會先exclusive建立一次性attempt、套用僅四path原patch，再驗四postimages／24保護／HEAD與refs，成功才寫root source-only窄決定；不stage／commit／push／CI。若root HEAD或任一preimage漂移，要fresh bounded核對後另留修正，不調低assert或直接覆檔。原件copy中的腳本與hard-coded producer paths都保原byte，只是原件，不應從root副本重跑而覆寫已固定streams；native原producer WT仍保留。

原controller 169/169/0fail/0skip、真Pillow route、13觀測、4正例與作者Pillow缺件／中途RED完整保留，各層不相加成unique native coverage。Pi尚未由本準備授接受；即使未來source窄採，最終同版CI／native／staging／formal／fullC11仍須各自原件，不由這裡代簽。

必要rollback只限本四path自有delta：兩舊檔在仍exact candidate、兩新檔無後續內容時先 `git apply --reverse --check` 本patch，再由root決定reverse；若已有新改動先協調，不reset整樹／回e498／刪別人檔。中途失敗保attempt與現場，不自動回退。
