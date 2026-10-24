# K3-R5：唯一 test-bootstrap fail-closed hunk

Root 已採原05a最終有限裁定：helper可窄接受、本機14PASS真有效；整組只剩原Pi report所列一個Python觀測失敗hunk。沿sameWT p3-calendar-child-k3-20261024 / branch p3/calendar-child-k3-20261024；R4 native未採，不從84重寫。你不獨占repo，不回退別人。

唯一產品允改 podcast/tools/lib/run-child.test.mjs 的既有內嵌Python String.raw字串。helper7368B/a129d15f整檔、全部JS/三舊testhunks/14斷言及45s worker、3s TERM、5s KILL、60s outer期限全部readonly。原R423537B/7703cb50，prefix811B、suffix19755B/oldoffset3782與const node後19500B逐byte保；只允該Python字串hunk。

必讀 C02-S2-K3-R4-pi-final-review/report.md 6613B SHA7b8c310c07189236977fc08db466d9ff261e7ab57644cefe40117cb81d5b2f11，照其中「唯一必修」精確hunk，不重新設計：
- children_error sticky latch；
- owned_children遇FileNotFoundError記repr，不假報成功空集合；只能回已記錄且仍活的Popen child.pid供原有boundedcleanup；
- Popen前先read owned_children，能力缺時不啟worker；
- finally末觀測錯誤必drained=false、cause含OWN_CHILDREN_UNAVAILABLE，facts包含children_error，原非zero125，不讓worker_exit0洗掉；
- 未知adopted descendants不冒已reap、不掃foreign，不加第二subreaper/新框架/平台fallback。

作者只一次短小test-only unavailable分支檢核，不重跑14/card/rescue；用實際抽出的最終Python字串，owned proc children的open精準局部注入FileNotFoundError，記Popen呼叫數。預期worker starts0、worker_exitnull、children_error非空、drainedfalse、cause明示、coordinator125；外部斷言成功0需與內部125分層記錄。測試注入不能改產品字串、不能skip/弱化14斷言或加假產品模組。保存exact執行腳本、argv/start/end/runtime/ns/raw/exit與beforeafter helper/regions pins。正常positive沿原可讀本機；controller在sourcegate後只新一次Node24 direct14與必要unavailable對照，不重跑card/rescue。

作者evidence僅 C02-S2-K3-R5-bootstrap-source/。原Cloud兩RED/超run/誤名controller、原本機PASS及所有舊report均readonly；本票不要求把Cloud轉綠，不歸因環境。新REPORT如實交付單一hunk與有限proof，不簽完整K/S2/native/formal。0新WT/Claude/Pi/agent/CI/VM/外部checkout/網路或金融API。

兩階段：本Root SEED_RELEASE只准封sameWT原R4 exactnative/source/本workorder/pins/release/實際prompt/原Pi report及必要refs，seed push後由root逐gitshow與remote再SUBMIT_RELEASE。真正task唯一nativeCloud attempts1，收到task即按已授工單實作，不因seed-only舊階段字串停等；沒有SUBMIT_RELEASE不自行submit。Root不寫產品。越hunk/readonly漂移/觀測失敗仍假drained即保負件拒收，不自行加輪。
