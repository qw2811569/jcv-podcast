# EP65 A2 交件

A2 source exporter／operator 修正完成；只做開發機本地測試與真 EP63 原件唯讀核對。真 EP65 仍 `WAITING_SOURCE / frozen:false`，本輪沒有新 native 成功取包。交件 2026-10-18(Sun) 02:07:54 +0800。共用環境 check PASS revision68；host jcv-code-dev，physical P3 canonical pilot。未 commit、未 copy 整合樹；B2 proof 與 D2 非本線 ownership。

- 契約：`ep65-a2-contract.md`。256檔／單檔16MiB／sources總128MiB／manifest4MiB／單次stdout1MiB；原 `ep65-frozen-export/v1`、sources path、四個原 sidecars 名稱保留。metadata index → 每塊384KiB raw lowercase hex → final全包重驗；新增逐塊request/native/transport SHA鏈，完整欄位與exact request prefix已列契約。當次sealed exporter仍只替換當前revision／state SHA兩處。
- 真 EP63 負例：兩brief + method snapshot解出139個bound sources，加4個未重複CORE=143檔，73,176,335 bytes，最大5,063,857 bytes。舊版對 `.tmp/post-close/latest.json` 回 `FORBIDDEN_SOURCE`，對 `data/raw/bfe8dab4e1a08faabbddf3b4249f143241e4bc062d31e79d6e8eef06cc93c46f.pdf` 回 `UNSUPPORTED_SOURCE`；法說會 `events[].end_date`／intake `investor_conferences[].end_date` 是未來calendar，原邏輯會錯擋。真原件的 `episode-registry.json`、`data/industry-map-series-state.json` 已不符當年brief pin，本版持續 `BOUND_SOURCE_DRIFT` 拒收；未重寫pin、未把歷史包稱作FROZEN。
- 安全邊界：只有brief pin精確綁定且role=`post_close_witness`的指定 `.tmp/post-close/latest.json`、以及精確綁定PDF能讀；其他dot/secret、越界、symlink、pin/終讀漂移仍拒。calendar只放法說會特定結構之end_date；as_of等資料日、market/session dates及取得日仍不得未來，所有辨識日期印西元年＋星期。保留兩個canonical brief --check、當日與市場雙證要求；不新增資料、來源或雙證PASS。
- 真傳輸根因：`remote-bridge-exec.mjs` 使用live terminal:data，180秒截止及外部exit marker；Bridge redactor每行64KiB後會截斷。實測舊單行100,012 bytes經真redactor僅65,549 bytes且含 `[truncated]`。terminal broadcast是直接ws.send；4MiB backpressure屬event subscribers，非本lane容量證明。最終用indent2 JSON，hex每segment256 chars／實體行<=48KiB，避免大單行與base64誤中secret模式；500lines session buffer不用於本operator的live接收。
- RED：`/tmp/ep65-a2-export-red.log` 32 tests，1 failure+5 errors（真73MB超40MiB、bound witness/PDF、calendar與新transport入口）；`/tmp/ep65-a2-operator-red.log` 11 tests，5 errors（缺bounded collect_run）；`/tmp/ep65-a2-redactor-red.log` 新wire入口先RED。16KiB純數字hex行之真redactor回放曾逾時；縮到256 chars後同真event路徑通過，未藉逾時重試正式機。
- GREEN：`PYTHONDONTWRITEBYTECODE=1 python3 ep65-data-export.test.py` 34 tests OK（15.586s，`/tmp/ep65-a2-export-green.log`）；operator同名test 12 tests OK（15.178s，`/tmp/ep65-a2-operator-green.log`）。包含真EP63唯讀143檔容量／合法calendar、已漂移兩來源拒收、16MiB邊界、整包73MB以上、截斷／竄改／final漂移拒收。`git diff --check` scoped四檔 PASS。
- 容量實跑：本地fake transport 143 sources／80,740,352 bytes，206 chunks＋index/final共208 calls，最大stdout823,900 bytes；sources逐byte相等、四sidecars及逐塊鏈保留。另以真remote operator source的事件累積／exit解析／收據落檔與真createRedactedOutput回放最大chunk，替換的只有credential loading、DNS、fetch/WebSocket及fixture標記，2.830s PASS，未讀秘密或連網。這是 **LOCAL_FAKE_TRANSPORT_NOT_NATIVE**，不當作正式驗收；fixture收據只存在自清的TemporaryDirectory。
- 舊收據：`ep65-data/run-20261017T172556Z-4e8f21f1/` 的native／source／transport hash仍與原source-manifest三項相符。既有失敗run保留。沒有正式SSH、writer/timer、行情連網、生稿、Notion/Drive/IG或EP64事實變更。
- 交主責：四檔bytes已固定。B2須按最終契約驗chunk/final，尤其data_hex每piece可到3072 segments、每segment<=256 chars；D2沿共用proof核完整鏈。交件前唯讀再查B2 helper，已對齊`<=3072 segments / <=256 chars`；只證程式碼契約一致，B/D整合測試由各線交付。A2未改B2檔。native每chunk重核全brief/pins與兩checker，呼叫數／總時長尚未正式量測；斷線、逾時、版本漂移保留raw並拒收，不自動放寬或續接。真EP65當日資料、雙證、native全鏈、B/D整合及內容驗收仍待主責，不能宣稱可錄。

| 檔案 | SHA256 |
|---|---|
| ep65-data-export.py | `a605867c13d44191e6e1546fbe918fc8eb11b02cd04dbae720447b05271b97be` |
| ep65-data-export.test.py | `298482055942b0c4d0a264c695db9a9bb7bc04632e074db539273fa41a46e9f4` |
| ep65-data-operator.py | `6866a8e7f5ab4e2b2405076bb618831c0f178e191f9c4d372a2b2e68dca32474` |
| ep65-data-operator.test.py | `b8b2891953a8b875233cf4d2e2254b72f801bbf378224a7dc8aa99833e884b4e` |
| ep65-a2-contract.md | `9a36c19b69da48a3818f04f797736d62ab8a56f238f9558afc29300bd853e611` |

本線授權交件為上述四個程式／測試及 `ep65-a2-contract.md`、本報告；兩progress板僅flock append。其他施工者修改保留。

主責CI整合註記：兩個真EP63/P2來源重播已在開發機有上述GREEN；clean checkout沒有這些gitignored／外repo原件，測試明標LOCAL_SOURCE_REPLAY_ONLY並skip，不將skip當CI已驗來源。其餘合成單元／bounded transport皆仍在CI執行。root整合只改兩個test的缺來源分支，exporter/operator bytes未改。
