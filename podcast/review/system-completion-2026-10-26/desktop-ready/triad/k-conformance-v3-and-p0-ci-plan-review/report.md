本輪僅供文靜讀，**0工具／執行／寫入／派工**。Root實跑／還原核定與下列source判斷分帳。

## 一、K test-v3：條件採框架，尚未最終接受

**CONDITIONAL ACCEPT_NARROW**；待已授唯一final完成、Root核同版後才落接受，不收本次K產品。

新9項確有行為測試：呼真API、立即修改caller物件、重算外層metadata後tamper、真helper syscall barrier、FIFO／ancestor替換、拒TERM真Git child及timeout/reap。不是固定status或source-regex oracle。

新observer亦有實質改善：
- descriptor pathname、`writeSync`及FileHandle讀寫可觀察；
- observer冷讀與產品實際readback分標；
- 不支援IO明列`OBSERVER_GAP/HARNESS`，不能要求產品改回指定寫法。

**接受範圍仍有限：**
- `Object.keys`的exact-frame斷言不完整排除symbol／hidden keys；deep-freeze也不等完整deep-owned證明。
- valid-outer-tamper已避免單純拿舊ref先拒，但仍主要證明與原event／derived identity不一致時拒收，不等所有自洽重算攻擊。
- 分塊readback觀察不獨立證明整次讀取同一generation；physical／same-buffer仍須產品source審。
- Git案例只證該Git child，不補W flock拒TERM策略；不升格完整process-tree清場。

依Root所報before：**68＝35PASS／27EXPECTED_RED／6NOT_REACHED、3goldens PASS；FULL33另為33PASS**。101全suite不是全綠，舊19個runtime缺件失敗永久保留。

final須同三owner pins、779 closure、5 selectors、68完整index、3goldens與FULL33一致，逐項核status／boundary／evidence，不只比總數。final後任何框架修訂均停交Root新裁，不能自續額。68不作整產品唯一oracle。

## 二、P0：ADOPT_WITH_MODIFICATIONS，可行但須補封接縫

採 **W唯一journal／private WeakMap handle、P編排、Q純validator**；closed10 exports、v3九欄保原、v4十四欄演進及三個具名mechanical hunks方向可採。

實作前補封：

1. **request先完成，再進prepare mutex callback。** metadata中「callback內request」不得照字面造成nested lock；P內只read/preflight→begin→materialize→reader→freeze。
2. **Q嚴守無IO。** 文件「Q可有safe-read/write helper」與純validator矛盾，刪除此授權；IO留W/P私有機械層。
3. 三producer的第二參數不是授權本身；W adapter每次使用仍須核live handle／permit。不得形成caller可供任意mechanics、繞業務檢查的公開捷徑。
4. 明訂現存brief／method／freeze的exact NOOP及不同bytes拒絕規則；不得overwrite或以rollback刪原件。
5. 封清楚packet ID canonicalization、manifest實際bytes及derived目錄關係，避免packet ID自我參照。
6. **STARTED只是durable狀態／correlation承諾**；本ABI沒有provider callback，不因此聲稱已呼真provider。permission provider採證另列。
7. 期限按完整10 selectors及實際呼叫批次封定；900s不是可首紅中止或造footer的理由。

### 分權排程

**採有界source-only並行方案**：獨立Cloud僅五個testpaths、0load／compile／import／probe／test；未接受K僅唯讀參考，不提前轉交W。

K接受且owner停寫停跑後，Root植入exact K及完整runtime；獨立tester **整體最多4dev＋final1**，Cloud0run仍同ledger。goldens／before真RED／source凍結後才交產品票4dev＋final1。文件Task5舊「1dev＋1final建議」不得另生額度。

closed10 allowlist由Root建檔封pin，tester只改指定case-local assertion block；其餘59／9／FULL保留，不雙跑舊closed5。

**providerRef可維持兩欄。** `run_id`明定為opaque application correlation，不冒provider API run ID。若填CSE，須標為native session ID；真same-session由Root native events連同nonce／packetSHA核，不能靠欄位自述。本票仍synthetic provider。

## 三、CI接件：ADOPT_WITH_MODIFICATIONS

准最小獨立source scope：

- `podcast/tools/test-desktop-ci-contracts.mjs`
- `podcast/tools/test-desktop-ci-contracts.test.mjs`
- 必要時 `podcast/tools/test-isolated-runtime.mjs`及其test，**僅private-env出口／main-entry guard**。

package／manifest／selector接線留最後整合owner；不改七pins、YAML、M1或profiles，不授CI launch。

接口須Root先封：
- 真checkout root、job私有proofroot；
- exact suite catalog：實際名稱、固定engine／argv、IDs／goldens、inputs pins；
- 串行共用index或獨立root後驗union，禁止concurrency2競寫；
- exit0 **且**完整固定集合全PASS、evidence／inventory／bytes／SHA皆有效；
- 非零仍冷封完整stdio／case樹／可逆archive，再清scratch，primary不可被cleanup遮蔽。

catalog還應拒重複ID、跨root／symlink逃逸及缺件；不得接任意shell。selftests只證synthetic receiver，最終T真required jobs覆蓋另驗。

**目前可採的是框架條件與兩項PLAN；不是K／P0／CI產品接受，也沒有新增任何launch授權。**