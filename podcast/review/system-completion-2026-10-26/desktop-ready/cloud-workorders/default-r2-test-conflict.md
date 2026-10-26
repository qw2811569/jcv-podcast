# Cloud：default／R2 單一 test conflict 整合

狀態：**工單／input bundle已備，Root尚未真派；不是source採用。**獨立有界票，0新增產品功能。你不是唯一作業者，不回退他人；不派模型／subagent／Cloud，不改VM、controller、metadata、profile、billing或外部checkout，不觸發GitHub／PR。

## 唯一owner與輸入

**唯一產品write：`podcast/tools/ep62-reselection.test.mjs`**。只解既有檔首import conflict，整合兩邊已存在的fixture語意；不改domain程式／資料／package／其他tests。

Root會封真seed／feature ref、unit／manifest SHA及v1 controller。預定feature `review/p3-default-r2-test-conflict-20261027`；不得自造其他票或CI ref。Root先封未接受merge-input（tree如下，血統84＋D），Cloud seed是Root封定的單parent施工起點；作者不可自行重merge／改parents／採H1。全部partial／RED仍保原。

無損包：`desktop-ready/cloud-inputs/default-r2-test-conflict/`；四全文及metadata在`payload/`，封裝SHA／bytes見外層 `bundle-manifest.json`。下列`base/r2-84/default-D/merge-result`各有原 `ep62-reselection.test.mjs`，不需fetch歷史／複製整棵工作樹。

|角色|Git ref／tree|SHA256|
|---|---|---|
|base|`0fc991e5bb5d517f790adc12b54345b51a86b205`|`2fd18ec1a0c30b0d9964c5bb06df7172ce521d982648fab422e532189768775c`|
|84|`84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`|`b99c7fbe63aafd4d5462f3103a631d1bdebeb97b4825983fd25735a2313fbfbe`|
|D|`61be6aef29358dc57aba4f2d418f32c22cb59350`|`5ed02a22ed8cf65b359cfb5d4b607ae58718717cb5797364e0d270707603bc49`|
|merge-result|`e90fc6bc813e268b610d90e13248ac904ed36a66`（非commit／未接受）|`a1ac6539809d78e007040c8618e76681420b4f42ec52d0ac77063591cb68dedd`|

`inputs.json`列stage1/2/3原blob、mode100644、完整bytes／SHA與conflict範圍；`mechanical-merge-original-readback.json`保原exit1、完整stdout/stderr。只此一conflict，不拿含markers的tree當已驗baseline。

## 實作邊界與必保語意

merge-result **第1–8行**：R2保`test` default import與named `after`；D保named `beforeEach`、`setupResearchGate/fakeGateHttp` import及原beforeEach callback（mock Date=2026-10-19T04:00:00Z，建立原private research-gate fixture）。可最小合併import，禁止重寫callback／改日期／關gate。

從原merge-result **第9行 `import assert…` 起到EOF必須逐byte相同**；suffix SHA `a9569bc7874377f87f0586e827817dd8d63e1e6308e045b7ac53768f5c6d8780` 以 `inputs.json`實際值為權威，Root封單前核對。這同時保留：

- R2的`createHistoryFixture({after})`、registered history、`sourceRoot`真工具路徑及warning history等既有修正；不退回讀live episode或新造stub。
- D兩處既有`fetchImpl:fakeGateHttp(t,…)`，不改成真外連／繞過guard。
- 所有原case／assert／受控mutation／原child argv及環境，0新增skip／only／todo／continue-on-error。不得刪assert、弱化expected、減範圍或碰已錄原件救綠。

`auto-merge-26-paths.json`列D全部26路徑；**其他25個merge-result blob/mode/SHA全凍結**。七CI pins與M1 fast **4131B／a4f3bc885688cf55c1fd851cd833aabb84a57de6c1845bae1ebb6b9abc06de99**原封；native4兩輸入原本均缺，後續由Root另採H1 exact4，不由本作者補。

## 原suite依賴與完整命令

從完整Root seed repo root跑，Node24.13.1與既有lockfile相符node_modules，Python3保原embedded scanner child。`suite-dependencies.json`列20個literal直接module、六原CLI entry、Python `scan_biaotai.py`、history／warning gzip及pins、package/lockfile；不是test-file-only checkout，也不冒稱已列盡computed-import/fs closure。依賴只讀，缺件交Root，不安裝套件／下載／造fixture／改production程式。

保原`fixtures/ep62-history/index.mjs`及158136B source-pins SHA `9136d4197512753bd44629cda8ebde56bc06d4d53645b48463de937afe712403`、兩個完整gzip。用原121／198／36列inventory驗真bytes，勿另複製歷史集數。原gate fixture只在private temp作業；不呼叫付費provider、FinMind真端點、模型、Notion、Drive或外部網路。

唯一完整suite（由v1 recorder實際launch，作者不另直接跑）：

```bash
node --test --test-concurrency=1 podcast/tools/ep62-reselection.test.mjs
```

**保實際Node預設reporter的全stdout/stderr、footer及exit；不冒TAP，不加NODE_OPTIONS／reporter wrapper，不改原child環境。**metadata `node --version`可記；不額外跑`node --check`、部分case、第二suite或其他source validation。

## 本票額度／收件

沿已接管v1 `node-source-capture.py` **10700B／SHA5d21e60b614e0396d514d2f1fde98f4ca8182f1154d2de976a5cc3d8a7e02dc8**，不改v1，不用v2 conformance case框架。Root seal manifest四欄＋engine=node-test：`source_paths`逐字採 `auto-merge-26-paths.json.v1_recorder_source_paths` **37件／merge-input原始1129421B**；dev_tests/final_tests皆只上述一檔。它釘owner、25auto-result、七pins、M1兩authority與history index/manifest，避免每輪snapshot整包歷史。其他依賴仍是固定seed tree，只許owner delta。

最多**4 dev＋1 final＋原Pi1**，不是必須用滿；每次dev都完整suite，同一manifest/closure。未解markers不用先買一輪已知syntax RED。正常RED有明定剩餘額度且新修法仍只在header時才續；若需動suffix／domain／依賴或缺原件，停交Root，不自行擴scope。UNKNOWN／timeout沿v1封鎖；缺load照v1 intent計次。全stdio收至自然footer，不能首RED kill。

```bash
python3 -I -B <ROOT_PINNED_V1_PATH> --manifest <ROOT_MANIFEST> \
  --manifest-sha256 <ROOT_MANIFEST_SHA256> --stage dev
# 封版：相同命令只換 --stage final，final後立即停寫／停跑。
```

Root seed先精確exclude `<unit>/raw/`、核raw未tracked/cached，作者不得`git add -A`或stage raw。只stage owner檔＋本unit明列的小archive/outcome/intent/seal，Root在native submit前封allowlist/outbound限額；大包保留、停交，不刪raw／舊595份原件。完整archive payload與inventory實際可還原，保每輪runtime pins／argv／PID／UTC／exit／before-after SHA、dev RED與final footer。v1 proof env原樣；不新增conformance index要求。

Root靜態收件：`case-assert-census.json`以Node內建Acorn純parse（未exec/import產品）核四版 **59 test registration sites／269 assert callsites**、同case/option集合、0skip/only/todo；merge非衝突body的assert AST multiset與accepted R2相同。兩個原literal for-loop會展開case，59不是runtime通過數，runtime只依真完整reporter。候選需同case／assert census、D原hook AST、保after binding，且suffix byte-exact；不以AST census代runtime。

**Done：**只一產品delta、37 pins前後／25auto-results／七pins／M1保、四input原件可回讀；final完整suite成功、0skip/cancel/todo、full archive/footer/actual exit0、候選與final執行SHA一致，Root後交原Pi。作者停，不建GitHub PR／push／trigger CI，不借此票宣稱H2／native／formal。Root稍後單獨封血統、採exact test delta，再採H1四產品；H2與其他K/Raw/v2工廠票各自caps／RED／驗收原件不變。
