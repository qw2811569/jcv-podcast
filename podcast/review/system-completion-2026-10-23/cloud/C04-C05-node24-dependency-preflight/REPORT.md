# C04／C05 Node24 依賴純讀準備

結果：P3 main 已有正確 Ajv，可供新 R1 review WT 做最小接線，不必 install。這張只證 Node24 dependency resolution；首次 C04 Pi 的七個 material blockers 與 REJECT 不變。

main 的 /home/chenkuichen/app/jcv-podcast/node_modules/ajv 是真實目錄、installed version 8.20.0。main、integration、first-Pi candidate 的 package.json 都要求 ^8.20.0；三份 lock 都鎖 8.20.0，lock SHA256 同為 690bd58a3f87c6e47a46582a1510de69822719c0ce1ccd5f5d09df7bf6ba9373。installed hidden lock 亦一致。

| 套件 | installed／三份 lock／hidden lock |
| --- | --- |
| ajv | 8.20.0 |
| fast-deep-equal | 3.1.3 |
| fast-uri | 3.1.4 |
| json-schema-traverse | 1.0.0 |
| require-from-string | 2.0.2 |

baseline.stdout 保存各 package JSON、entry realpath／bytes／SHA；dependency-evidence.json 保存 package／lock 對帳、原始 suite 指針與 mapping 全文。

## 實際 Node24 解析

binary 是 /home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node，actual process.version=v24.13.1。清除外來 NODE_OPTIONS；一次 baseline、一次預載既有 P3 mapping。兩次只做 resolver／fs metadata，沒有 evaluate Ajv 或產品模組，沒有 --test。

- 預設：以三樹實際 prepare-industry-map.mjs 的 URL 當 parent；main 可解析 ajv、ajv/dist/2020.js。integration、candidate 都是 ERR_MODULE_NOT_FOUND，且沒有 node_modules。
- 加入既有 ajv-only preload：integration、candidate 皆解析到 main 的相同真 entry／bytes／SHA，未修改任何工作樹。

三樹的 prepare-industry-map.mjs:8 真消費 ajv/dist/2020.js。實際目標 /home/chenkuichen/app/jcv-podcast/node_modules/ajv/dist/2020.js 為 2894 bytes，SHA256 908e9670b478b2ba126802a221b7e47006f50cf467e2c5dd7935d3dbef10a20a。兩次 raw argv／stdout／stderr／exit 在 baseline.*、mapped.*。resolver receipt exit 0 表示讀證完成，不是 suite 通過。

## 新 R1 review WT 的最小 mapping

使用既有 cloud/C05-C06-R1-pi-review/dependencies.mjs 的九行 registerHooks：createRequire 指向 P3 main node_modules/ajv/package.json；僅對 ajv 或 ajv/ 導到 require.resolve 的真 installed 檔案，其餘 nextResolve 不變。四個依賴亦可在同一 P3 安裝樹實際解析，不建立 Ajv stub。

之後把已核 hook 原 bytes 複製到新 R1 自己的 evidence 目錄，保留其 SHA；以新 R1 WT 為 cwd。這張未複製、未套用。完整 argv 模板在 dependency-evidence.json：

    /home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node --import <NEW_R1_EVIDENCE_DIR>/dependencies.mjs --test podcast/tools/event-runtime-scope.test.mjs podcast/tools/prepare-cowork-materials.test.mjs podcast/tools/build-cowork-brief.test.mjs podcast/tools/lib/event-runtime-context.test.mjs podcast/tools/check-cowork-brief.test.mjs

執行前重核 package／lock／installed pins，將 hook、actual argv 與 Node24 原件納入新 R1。這張的 --experimental-import-meta-resolve 只為指定 parent URL 讀證，不是 suite 的必要 flag。新 R1 WT 尚未建立／解析，本張也未證五檔 suite、test worker 或其他 bare dependencies 已通過；整個套件內容未在此重新驗證。

## 原首次 Pi 負證據

candidate 是 /home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-combined-review-20261023。原 suite.json 為一次 Node24 五檔 argv、exit 1；原報告 49 tests、48 pass、1 fail。builder.test 因 prepare-industry-map import 缺 Ajv 而沒有載入，assertions_run=0；這個 file load failure 不是產品 assertion fail，也不能把其餘 48 pass 稱為五檔完整成功。

parent 指定 native envelope thread 9d27bfef-e818-4cc8-99b6-2c05c1cd6f55。原件保持；本票未呼叫 Pi、未重開初審、未重跑 suite。依賴 mapping 準備不清除七個 source blockers。

只新增本目錄 report／resolver driver／raw receipts；source、test、package、lock、node_modules、舊 Pi WT 未改，install／network／Git／model／suite 均 0。沒有讀 credentials、其他專案 checkout 或掃全機。artifact-sha256.json 列小型原件 bytes／SHA（不自我雜湊），總量受 32768-byte cap；首次過大的 report 排版在寫入前由 cap guard 擋下，只壓縮 metadata，未重跑 resolver。
