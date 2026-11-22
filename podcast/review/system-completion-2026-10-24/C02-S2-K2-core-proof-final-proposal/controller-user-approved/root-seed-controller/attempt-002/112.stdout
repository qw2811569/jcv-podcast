# 原 05a：forward STOCK 年度 G／range／purpose 窄澄清

**裁定：可以，屬前報告 closed compatibility 內可採的工程表示，不是「不相關 G 硬塞」。**

關鍵是：**G 的 source coverage、B 的本次需求範圍、policy 算出的金融 window 是三個不同層次。** 本次查詢不必命中 G 中每一個 exception。年度 G 以 annual 為基底、保留當時已知的 10/23 exception；查 11/02–06 得到一般開市週，仍是真正消費該年度 view。不能要求「有 exception 命中」才算合法 forward；也不能把沒有命中的 exception 宣稱為該週結果的原因。

本澄清僅消除前報告 §2.3 的歧義；不改 sealed report、不重審 41 paths／43 rows、不接受實作。依 Root 本次明示，actual accepted base 為 `84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`（C11 四 delta 已採）；不另重審 C11。

## 1. 最小 closed schema

下列是**提議欄位／schema**，由 Root 納入新 sealed draft、程式明確辨識；不是現有程式已接受。`ref` 一律 `{path, bytes, sha256}`。符號 A、R、P、Q、G、B、E、T 由正常 producer／原件填入，**不是可直接通過驗證的假 path、digest、authority 或簽名**。

### G：年度 source view，不是全年未來事實的保證

```text
YearView = {
  contract: "closure-bundle/v3",
  profile: "TWSE_CALENDAR_YEAR_VIEW_KNOWN_EXCEPTIONS/v1",
  scope: {
    market: "TWSE", calendar_year: 2026,
    from: "2026-01-01", through: "2026-12-31"
  },
  source_as_of: "2026-10-24T01:58:52.525577+00:00",
  exception_inventory: "EXPLICIT_KNOWN_FACTS_NOT_FUTURE_COMPLETENESS",
  annual_ref: A,
  exceptions: [{
    date: "2026-10-23", closure: "FULL_DAY",
    sources: [TWSE_descriptor, TPEx_descriptor]
  }]
}
G = SHA256(normal-producer canonical YearView bytes)
```

- **profile／scope／as-of／inventory／全 refs 都在 G 的 hash 內**。必須正常 builder 重驗原 annual、原件及 metadata 後建立新 G；不能在原 recording-only G 旁貼 year 標籤、借舊 brand 或只改 B 自述。
- 此票的 closed profile 僅允許 year=2026、已核的 TWSE/TPEx 10/23 全日 exception、原 annual source/bytes。不是准許任意年份／公告／市場。TPEx 是雙市場來源核對，policy market 仍 TWSE。
- 年度 scope 是 annual 基底的覆蓋域；不得用幾列不完整資料宣稱全年完整。annual 須過原 parser／coverage gates；不修改原 annual，exception 只在新 view 疊加。
- `source_as_of` 上列值來自既有 direct readback 的 `at`，表示**這批證據的 snapshot 截點**，不代表此時已窮盡所有公告，也不是新 profile 的批准／建立時間。新 G 的實際建立、profile 工程採用與 B 綁定時間另由正常流程記錄。
- 此 inventory 只說明確帶入的已知 approved facts，不宣稱 10/24 以後沒有新閉市；也不能略掉當次正常入口依既有 source-selection/currentness gates 必須帶入的其他已知有效事實。此澄清不新增或豁免 freshness 政策。

### B：本次發行的用途、需求與可用性

```text
Binding = {
  contract: "episode-calendar-source-binding/v1",
  source_profile: "TWSE_CALENDAR_YEAR_VIEW_KNOWN_EXCEPTIONS/v1",
  view_ref: {path: year_view_path, bytes: year_view_bytes, sha256: G},
  episode: E, registry_ref: R,
  registry_air_date: "2026-10-30", selection_date: "2026-10-30",
  purpose: "FORWARD_ISSUANCE",
  required_calendar_range: {from: "2026-10-26", through: "2026-11-06"},
  policy_ref: P, authority_refs: Q,
  source_cutoff_at: "2026-10-30T20:00:00+08:00",
  bound_at: T_B, previous_binding_ref: null
}
B = SHA256(normal-producer canonical Binding bytes)
```

這個範例 range 明列 selection 週及依原 policy 要計算的下一週；**不為了命中 exception 拉回 10/23**。範例時刻只屬隔離 future fixture；仍須過原正常 job time gate，不能藉它改門檻／倒填真時間。E/R 是該 fixture 真實一致的 episode/registry row；P/Q 是原 effective v3 policy/authority lineage，不能現造裁示。

實作驗證：`實際 caller 的日曆需求 ⊆ B.required_calendar_range ⊆ G.scope`。若正常 material/context consumer 還需要較早 lookback，正常 producer 必據其真需求宣告聯集範圍；不得漏宣告、任意擴到某日以湊例，或把本例 range 當所有 consumer 已證足夠。G 可以含 range 外的已知 exception；**不要求 exceptions ⊆ B.range，更不要求每次 window 命中 exception**。

T_B 必是正常流程的綁定時點，滿足 `全部所需 source 可用、profile 已工程採用、B 已綁定 ≤ source_cutoff ≤ decision ≤ issuance`，並過原期限／sequence gates。source 可用性含真 receipt／local import provenance；不是從 publication date 推得。此處沒有預先產生任何這類新紀錄。

`previous_binding_ref:null` 僅示首建；既有 create-only／previousG／previous-binding、physical root/path provenance、consumed 不可重綁等義務照舊，不因年度 view 省略或更換。

### issuance-v4：引用 B，不改金融尺

```text
issuance.contract = 原設計的新 issuance/v4 discriminator
issuance.calendar_source = {
  profile: "TWSE_CALENDAR_YEAR_VIEW_KNOWN_EXCEPTIONS/v1",
  binding_ref: {path: binding_path, bytes: binding_bytes, sha256: B},
  view_generation: G
}
```

B 已可導回 G；重列的 `view_generation` 必與 B exact，不能有第二套可選 authority。v4 checker 從自己 B 驗 effective v3 P/Q、episode/date/purpose/cutoff/range、私有 provenance 及全 refs，再按**原 v3 規則**導出 window。不能用 recording-only B、G=null、annual legacy brand、任意自稱 compatible object 代替。

此特定 new profile 必有實體非空 G 及明列 10/23 approved facts；**窗口內 applied exceptions 為空是合法結果，G／所需證據為空不是。** 這不是禁止舊 annual-only API；它們保留自己的原契約。

## 2. Needed raw／text／receipt refs

每次 consumption／最後 protected initiation 仍 full fresh，至少為 **A＋TWSE raw/text＋TPEx raw/text 五 refs**，另 fresh 所有用於 availability／extraction／authority 的 pinned receipts。沒有命中 10/23，不能省查那四個 raw/text refs。

| ref | 必須保留的內容／關係 |
|---|---|
| A | 原已允許的年度原件/Calendar evidence，原 bytes/SHA/source，不為配合 exception 改 annual；episode CALENDAR copy 如另一路徑，須 exact bytes/SHA、自己的 receipt。可用性依原 metadata 或正常 local import 紀錄，不造 issuer fetch 時間。 |
| TWSE raw | 原 PDF 113085B，SHA `07cdb8663b36ad6a89f4568fd653f6bdb8c2699af60781187c1d8e77279cbd5f`。 |
| TWSE text | 舊 PDF.js extraction 363B，SHA `7aa1cf01b845b86910d4e391e50578bf5871250261263ea97f037951d2f453f7`；保留 extraction 原 receipt 與同 PDF bytes 關係，不能稱本次新抽取。 |
| TPEx raw | detail id=23117，703B，SHA `5f4f06dbe27a1bf5c4cf8731dda35ad29e15a1338e8cf3e23cef15f53d0bc220`。 |
| TPEx text | 正常 extractor 的真 text ref/triple，核 raw→text 與全日休市語義；這裡不發明其 bytes/SHA。 |
| retrieval receipt | `podcast/review/system-completion-2026-10-24/C02-official-readback-20261024/root-direct-official-source-readback.json`，1903B，SHA `89f6fc2b3ed66b7d772dcb7f039f893d6aa491cb873ec3a8f540c96860a7f119`；TWSE 真取得 `2026-10-24T01:55:00.844667+00:00`，TPEx `2026-10-24T01:54:05.494118+00:00`。各 descriptor 釘同一 receipt ref 及自己的 record key。 |
| extraction 原 receipt | `podcast/review/system-completion-2026-10-23/cloud/closure-authority-audit.json` 的對應 record/ref；原 audit SHA `ba24b401d0591669040e485e3c986014c23f9796ed424315264678d26d0a159e`。不可把 raw_base64、舊 fetch 或原 text 的來源關係抹掉。 |

上述是 repo-relative 既有 receipt 位置；新 source bank 必保存正常准入的實體檔案 refs，audit 內嵌 bytes 不能當「已存在的 raw path」。正常 importer 要核它們與 receipts exact，不信任自填 SHA。PDF text 重用不創造新的取得日。

本最小例兩 issuer publication 都採 date-only `{date:"2026-10-22", at:null, precision:"date"}`。若採 TWSE 更細分鐘精度，另需原 detail JSON 的 pinned 原件/receipt；不能由 `202610222010` 生造秒精度 instant。保留真 retrieval 小數精度；不能截早再稱 exact。

## 3. 一正兩負

### 正 P1：年度 G → 10/30 forward STOCK 正常全鏈

Tuple：`(G.year=2026, evidence-as-of=真10/24, facts={10/23全休市}, B.purpose=FORWARD_ISSUANCE, B.selection=10/30, B.range=10/26..11/06, B.cutoff=10/30 20:00+08:00, P/Q=原effective-v3)`；其餘所需 source、profile 工程採用、B 綁定都在 fixture cutoff 前，正常 decision/issuance 在原允許時窗與期限內。

原 policy 真導出 **entry=11/02、exit=11/06**（前提是 fixture annual 原件確列這些日為 trading sessions）。`applied_exceptions=[]`；10/23 留在已驗年度 inventory，不改這週結果。正常 producer→B→正常 STOCK job/decision/互審→v4→checker/consumer→freeze 必真走同一 G/B，原 stock/價格/sequence/authority 等 gates 全過，不能靠 fixture 特權省掉。

**合法理由：**選股後一週的原經濟尺完全不變；年度資料確實覆蓋查詢；所有採用證據早於該次決策。年度 G 既不是 recording-only G，也不是為假命中加入另一個閉市。這可以形成**完整合法 forward STOCK 的 local fixture/source 正例**，不缺一份 11 月未來閉市公告，也不需要新增 owner 金融裁示。尚未實作/執行，不能先算 Done。

另以同一 known-facts view 查 10/16 selection 的歷史日曆 window，可證 10/23 exception 使 exit=10/22；這只是 resolver 語義證明，**不把當年的 STOCK 發行合法化**，也不替代 P1 正常全鏈。

### 負 N1：倒灌歷史金融發行

保持真 10/24 年度 G，改成 `selection=10/16、decision/issuance=10/16、purpose=FORWARD_ISSUANCE`，希望 entry=10/19、exit=10/22。

**不合法：**raw 實取/採用晚於決策 cutoff；publication 較早、同 bytes 或現在能重算日曆均無法補足當時 availability。正常 caller 須在下一 protected effect 前拒；不能倒填 receipts、改成 known-facts 後冒金融正例，或回填舊 issuance。

### 負 N2：年度-only 空 G 偽裝新 profile

保持 10/30／range／purpose，卻令 `calendar_source.view_generation=null`，只給原 annual_ref，聲稱「11/02–06 沒命中 exception，所以可跳過新 G、四個 raw/text 與 receipts」。

**不合法：**本 profile 要驗的是已採年度 source view 的身分、inventory 及 provenance，不只是計算本週兩個日期。缺 G／refs 不能退回 legacy annual brand 仍稱 v4 forward 全鏈。正常 caller 必拒；同理，直接拿舊 recording-only date-scope G 改 B 標籤也不滿足此 schema。

## 4. 關帳界線與既有結論不變

- P1 真全鏈通過可證合法 forward STOCK 在 **local fixture/source** 層成立；known-facts 例可證閉市 resolver 語義。合併仍不能自動關其餘 fences、43-row 義務或 native/formal。
- 沒有新未來閉市 raw，不阻塞一般開市週的 P1；若要證「未來實際閉市週金融發行/結算」native 正例，才需要該週真公告、當時可用的 receipts、真正常決策及後續真價格證據。不能製造公告/owner 簽名/未來實績補關。
- 真正阻塞 local full Done 的是待實作/待證的正常全鏈及既有 gates，不是強迫 exception 與金融 window 相交。若既有 policy/authority/annual 或所需其他 inputs 不能真通過，P1 也不得宣告成功；不能用本 profile 免驗。
- legacy v1-v3 重播、old annual parser/resolver、v2/S1 snapshot/fresh contract/static API 全不改；只在明確的新 v3 year-profile／issuance-v4 分支實作。本輪沒有 source edits、產品 tests、模型/agent/Cloud/CI/VM/network calls 或新 dispatch。
- 前報告 SHA `9b78eecb19d1250517a0206b7db8c0ae55d61945cb622eb9280e8dcd7cf23cdf` 保持原樣。既有 native final 與 MCP timeout/isError 分層紀錄保留；不重開或改寫。
