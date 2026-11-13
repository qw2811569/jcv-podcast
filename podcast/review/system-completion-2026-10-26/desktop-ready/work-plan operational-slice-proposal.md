# Wednesday 可讀候選材料的最小 operational slice

2026-10-27，只讀核對。程式基線 **72ec6f90311492aea35cc1219f89968714029620**；本輪未執行 Node、原 CLI、模型、Cloud、API、正式寫入或採碼。CI 三份新 draft 已停改。本案不取消原看板工程承諾。

**結論：可以平行交「隔離原件＋原 Desktop 產出的閱讀版研究／候選稿＋人審」；不能說既有 Skill 的新集正常製稿入口已接通。** 72ec6f 的獨立財務取料 CLI、既有檔案／brief checker 可用；原 native UUID／primary Doc 全文回件已有真技術原件。全套 `新集 research prepare → Desktop → research 採用 → writing → raw3 → canonical` 在已接受版本沒有完整 public normal 接線。狹義交付停在候選閱讀材料，**不寫 staged／inbox／canonical／Notion，不宣稱可錄、正式、手機或排程完成**。

## 已有原件與明確界線

| 節點 | 可直接沿用 | 不能外推 |
|---|---|---|
| 原件取料 | 72ec6f `collect-candidate-financials.mjs` public CLI，可顯式給既有候選池及實際截至日，原始收據＋財務 manifest 寫隔離 root | 不是完整 research brief、當日市場包或雙市場排名驗收；warnings／缺件照留 |
| 既有研究素材 | 已存在且 checker 驗回的 research brief／required_inputs／方法快照、真 PDF／舊集實錄可唯讀交閱讀 | 不從檔名推 EP、不把缺 brief／缺 research-pack 補成完整，不把舊資料改日期 |
| 單一 Desktop | 原 CSE `cse_018F8YnQM393vnvF5npzqFeN`／session `3233672d-c071-5353-afee-f01f6ba9abb8`，原三步及 Drive16 不重做 | 不加第二 Claude／CLI 作者，不把這次當新 native writer/grant 的成功 |
| 原生運送 | `native-uuid-large-canary-20261027/12-root-native32-and-primary-doc-readback.json`：32MiB whole SHA、真 Bash 263／267、Doc create 270、Root get_document 全 UTF16 ranges | 未證安全 archive 解包與完整 P0/P1；最小案先交獨立原檔／文字，不需要借未採 decoder 解壓 |
| 回件 | 指定原 exchange folder `1z9p5pYnf_iBeao-UhsngptOIPf2tWZw2`；Doc 作首次生成原件，Root 取真 ID／parent／revision／create input／完整本文，字串 UTF8 encode 一次 | Claude preview 274 已被拒；NFD→NFC 的 create 前變形負件保。Doc 不是已收到的 canonical raw3，也不是原 Skill 所稱 `.md` 原件收件 |
| 人審 | Root／原 Pi／同一 Claude 依原件審主張、反證、數據日期、口吻；交 Doc 可讀連結與明確缺件 | 人審接受不代 checker、recording-ready 或 release gate，不倒填來源／錄音時間 |

## 72ec6f 真入口與可用命令

下列是**給 Root 後續裁定的 literal CLI 範本，本輪全部未執行**。`PODCAST_CODE72` 必是 Root 已核 exact72 的程式來源；`PODCAST_SLICE_ROOT` 必是新建、非正式、非 main/R2 runtime、無 provider 憑證的 review 專用 root。只複製必要原件與依賴，不複製整棵歷史。`PODCAST_EP` 從真 registry 唯讀確認，不假定 active 已 rollover；`PODCAST_STOCKS` 沿已核候選母體，不由模型憑空選；`PODCAST_ASOF` 只能是真實可用資料日。

```bash
node "$PODCAST_CODE72/podcast/tools/collect-candidate-financials.mjs" \
  --podcast-dir "$PODCAST_SLICE_ROOT" --episode "$PODCAST_EP" \
  --as-of "$PODCAST_ASOF" --stocks "$PODCAST_STOCKS" --write
```

入口／輸出：`collectCandidateFinancials()` L821 起、CLI L1183 起；寫 `<EP>/editorial-intake-sources/research/candidate-financials.json` 與原始來源收據。CLI 沒有 `--fetched-at`，使用真正抓取時間；cache hit 保原 retrieved_at；事後補抓標 retro。**此 CLI 不替 caller 核正式 registry／已錄保護**：Root 必須先確認獨立輸出 root 與新候選 EP 命名，絕不指到既有已錄／已消費目錄。不加 `--refresh` 重買或蓋原件。

若已經有真 brief，可在其隔離唯讀副本使用既有 checker：

```bash
node "$PODCAST_CODE72/podcast/tools/check-cowork-brief.mjs" \
  --podcast-dir "$PODCAST_SLICE_ROOT" --episode "$PODCAST_EP" --phase research --check
node "$PODCAST_CODE72/podcast/tools/run-cowork-handoff.mjs" \
  --podcast-dir "$PODCAST_SLICE_ROOT" --episode "$PODCAST_EP" --phase writing --mode status
```

status 的 CLI **只接受 `--phase writing`**；不是 `--phase research --mode status`。如實記 `INPUT_BLOCKED`／`RESEARCH_REQUIRED`／已錄保護等原值，缺件不補 fake study。特殊 replay root 還受原 explicit replay receipt 限制，不任意加 flag 繞過。

原 normal producer（只列真入口，**目前不建議在 Dev 當正式寫入執行**）：

```bash
node tools/run-cowork-handoff.mjs --episode "$PODCAST_EP" --phase research --mode prepare
node tools/run-cowork-handoff.mjs --episode "$PODCAST_EP" --phase writing --mode prepare
node tools/run-cowork-handoff.mjs --episode "$PODCAST_EP" --phase research --mode check
node tools/run-cowork-handoff.mjs --episode "$PODCAST_EP" --phase writing --mode check
```

`buildCoworkHandoffPlan()` L197–263：research prepare 先驗 post-close witness，週三另 freeze 行業地圖（16:45 前 `IMAP_NOT_YET`），再同步追蹤母體、material/news/market/docs、shared research publish、research brief。**不是純 preview／read-only**，會寫資料，且仍不產研究文章；研究文章由原 author runner 的模型步驟才產生。writing prepare 必先驗 `staged/research-pack.md`，不會取代研究。`executeCoworkHandoffPlan()` L273 起在每一步前保錄音／已交接來源，不刪 marker／lock。

## 真正常路徑阻點，不能借 legacy 偷接

1. **無 research-pack 的新集**：legacy research prepare 只交 brief／materials；`inspectCoworkHandoff()` L144–154 回 `RESEARCH_REQUIRED`，web inspect L272 回 `WAITING_RESEARCH`。不能拿 financial manifest 或人審 Doc 冒完整 writing packet。
2. **accepted web helper 不是可用的新集 CLI**：72ec6f `exportWebNormalPacket()` L499 預設 `DISABLED_BY_DEFAULT`；需真 `SOURCE_READY`、source freeze、研究及 writing brief，再核既有 `AUTHORITY_BOUND`。本輪 `git grep` 只有 lib 內定義／呼叫，沒有已接 normal producer 的 public CLI；不新寫 `node -e` adapter、不卡 actor:code 或重 provision authority 來冒 native 授權。
3. **Skill 仍明示待接線**：`desktop-writer/references/delivery-contract.md` 是 `PROPOSED_PRODUCER_NOT_IMPLEMENTED`／adapter pending；`SKILL.md` 要程式 session packet＋同版 source-manifest，缺就停。附件可讀方法，不等於正式 session packet。Doc 新技術路線也未成 accepted Skill consumer，**不用兩句正式口令冒稱已走通 Skill**；若 Root 裁候選案，給原 CSE 明確「閱讀原件、產研究／候選閱讀稿」任務與邊界。
4. **`--replay` 不是未來 prepare**：`check-replay-isolation.mjs` 要專用 historical layout／replay-receipt、真 refetch，且 builtDay 必須晚於 air_date；未來週三會 `REPLAY_NOT_HISTORICAL`。不改 registry／日期／clock，不移除錄音證據或 source freeze。`--resume-recording` 也不是 native writer grant。
5. `current-normal-source/receipt.json` 是 **10/26 的 ep64 舊快照**（SKIPPED／authority WAITING），只證當時，不能當 10/28 新集現況。現在新 EP／來源是否已在正式 runtime，Root 要沿既有唯讀原件再核；本案未做 fresh CLI／API，不宣稱已備齊。

## Root 可平行派的最小內容工作

1. **Root 先關實際輸入與單作者範圍**：確認真 EP／播出日、實際 data_as_of／取得日；只交已核舊材料及隔離新取得原件，列缺件。不啟 legacy paid author、另一 Claude 或新 schedule；先核舊正式作者沒有正在寫同一工作，保留其 guard／transaction／費用帳。無法確保同時只有一工作就不開內容 turn，不能靠新 W 尚未接受而假造 grant。
2. **原 Desktop 只寫候選 Doc**：先研究／最強反證、逐原件列 READ／SKIPPED；資料不足交具名研究缺口或候選大綱，不填收盤數字。已有足夠原料才交候選口播、標題敘述、自審。Doc 是第一次生成原件，不宣稱複製既有 local bytes；不讓模型填 SHA／PASS。
3. **Root 全文核收與人審**：用已驗的真 native create ID／folder／revision／full get_document，完整讀回後保存原 Doc JSON 字串 UTF8 bytes，保 create 前變形與 preview 拒件，不做 NFC／CRLF／尾 LF 正規化。只存新 review 區，供人直接開全文與來源對照；不投 generic inbox、不呼叫 adoption。

這一終點可以誠實回報「**原 Desktop 已交可讀研究／候選稿，Root 已核完整回件並人審**」。它不需要部署新 W/P0/PhaseII 才能閱讀、研究、回傳 Doc；**自動跨程序 owner/grant、研究 checker/transaction 採用、writing 真 packet identity、raw3 lineage/canonical／錄前 consumer 則仍依賴新工程接受**。正式 writer 仍只在 jcv-dev，Dev 隔離取料不提升為正式 writer；正式機不跑一般測試。

Root 與原兩方可直接裁這個窄內容交付是否先做，不重問本人三步／Drive／token。原工程 required4/H2、73/native/formal、手機自然仍各待其原件，這份 proposal 不改看板完成欄。
