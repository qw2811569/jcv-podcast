# X 原唯一 R1：保留成立的 RPC 啟動界線，補原 effects 與來源

原初 Pi `report.md` 4614B／SHA `dfc4f2c5d2b760e369ed566a5e7bbf656c30b0aecb27dff4733ccbbddb36dd23` 全文為修正依據。本裁示只釐清同一未啟動原 R1 的實作邊界，不增票、不改原兩產品／兩測試、25最低 groups 與全部 normal／雙 OS／原件義務，不授 canonical cutover。產品仍由真 Codex Cloud；最多三 dev＋freeze 後原完整 unfiltered focused final 一次，final RED 停；一次原 Pi，沿 Root 共用 unspent-original-r1 裁示。

## 保留已成立的非同步接口

Pi已具體確認 `guardNotionClient` 的 leaf callback 只同步指定 `pending` 並回傳 undefined；原 stdio transport 在第一個 await 前真 stdin.write，Promise 在 leaf 外 await。這裡沒有「leaf 回傳 Promise」的缺陷。兩個 async save 的實際 atomic/persist 也是同步執行而 Promise 在外等待。不能只看到 async 字樣就整段重寫，或引入新的 transport／executor／mock success。

每個實際 search/read/create/update/每次 append、每個 response-save 和 resume 仍須 fresh／own checked pair；同步 initiation fidelity 與真 stdin／call 開始順序要採證，零外網 transport 也須保相同真同步啟動語義。不能因 outer Proxy 已守一次就把後續採用／儲存視為全部受守。

## 一次 leaf 完成真 start 與 PID，不重入

K3 startGuard 取來源 leaf 後同步 start 並呼叫 onSpawn；onSpawn 不再呼叫 sourceEffect 取第二次同 leaf。真 child start 與同步 PID／reservation bookkeeping 在該次 leaf 內完成，等待在外。持久化拒絕時如實保 child 已 spawn、原 PID 與 cleanup/cause，不能記 spawn0、refund 或再買一次。

## 不漏前置 stage 與 canonical 寫入

delivery 原 F23/F25 的 job／round 目錄、snapshot copies、closeRound raw、budget／history、pending/delivery/DELIVERED receipts 與 `adoptDelivery` 的兩 target/callers／公開 API 依 actual 群接線，不能只守後置 receipt。原 outer ownership 期間核自己的 immutable B/G、exact checked raw pair；每個同步 canonical 群前再次 fresh，Notion await 後來源漂移不得繼續 adoption。部分成功／正常 readback／closed7 均採實值，合法已花費額度與外部效果保留，不用 rollback/refund／fork 洗掉。

source-critical／K3 cleanup 先原物件上拋；recordable、outer catch／finally reconcile 不得把它改寫 NOTION_FAILED、ordinary failed state／note 或以新拒絕遮原 cause。非來源的原 business error 分類保持原義。

## context 與 web 歷史自己的來源

descriptor closed keys 用集合／型態比較，合法 key reorder 必接受；CLI duplicate／missing/type 與 JSON duplicate 要在被覆寫前拒絕，physical ABS／episode／B.selection_date／operation purpose／實際需求 range union 都實核。新的來源拒絕沿既定 typed critical，不能只用普通 Error 或 WebSessionError。required 判定涵蓋 own artifacts、partial／sidecar 與 early unavailable，不能只看 ambient PIN。

已 consumed／reservation resume、readLineage／cutover 使用自己 immutable subject/context/reservation 的 B/G 與已核 source refs，不能用目前 PIN 收編舊 intent。F27–F30 原 packet逐blob＋manifest／reservation／NOOP race final journal已分群的成立部分保留；F28 context blobs 與 context JSON、F30 raw/derived 與 receipt commit/fault boundaries 按原群分開 fresh。最後採用重核同 checked packet source 關係，保 winner/loser/NOOP、exact-parent、r0/r1 cap、authority 和 API 原值；不另開 counter，不重 provision，不翻 canonical_consumer=false。

## 原件與 scope

每版完整 before/executed/after、dev/final raw、normal、PID／barriers／counters、targets bytes/SHA/inode、companion/readback、cleanup／typed identity 都須交回。初票只有四 native blobs 與兩個 unbound unexpected-descriptor tests；這只證交付版與該兩負測，不能證 bound正常或25群；缺 raw 不推未跑、不填 PASS。

schedule／Drive／prewrite grant、author role／inbox 與 native canonical 接線不屬本票。其他 source/tests／K2/K3／fixture／金融時間 gate 唯讀；原 92／43／90/fullK2/C14CI/native/formal 全 held。Root 0產品修改／測試／source接受。
