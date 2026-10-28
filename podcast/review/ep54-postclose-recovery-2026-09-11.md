# EP54 收盤原料恢復紀錄

日期：2026-09-11(Fri)。本紀錄區分原料驗證、Cowork 接手及可錄製稿件，三者不能互相冒充。

## 已定位的連續故障

1. **TPEx 傳輸**：Mac 收到 HTTP 200 後，body 卡在部分位元組；既有三次重試都走同一路徑。既有 VM `jcv-dev` 代取相同官方 URL 可取得完整 JSON。新增限官方 TPEx 路徑、有限期限的備援傳輸；保留官方原件及日期、SHA，不把 VM 當第二資料來源。SSH 認證／host key 錯誤不繞過，關閉該進程備援並回原 Mac 路徑。
2. **契約版本**：EP54 manifest 仍綁移除段落硬限時前的 type SHA。核對只有兩段 note 差異後，僅更新本期 contract_ref.type_sha256，保留既有動態成品路徑；未改舊集契約。
3. **Friday 開獎初始化**：正常 recording 流程假定 definition lock 已手動建立。新增從唯一前一期、相同觀察窗口、已封存 calls 自動初始化及驗證，日期寫實際建立日，缺公開證據不捏造公開命中率。
4. **錄音與發布耦合**：錄音開獎原料竟要求本期新選股 issuance 已發行。recording 改驗精確前期來源與結算 `--reveal ep54`；release 完整驗收仍保留，不提前放行新圖卡。
5. **逐檔 MOPS 財報**：17:32 青雲 5386 單一 POST HTTP 307 使研究原料整包停止。17:34 相同官方 URL、公司、115 年第 2 季表單實測 HTTP 200，完整 25,467 bytes、無 Location。原失敗沒有留下 Location，因此不能判定永久搬家；修復方向為原端點有限重試、完整 body 期限及 status/Location 診斷。

## 恢復界線

- 17:29 收盤證據：9/7–9/11 五個交易日、上市櫃 10 列；族群原料 1,966 檔；recording_data_status=READY。
- witness SHA：`29f73a948187224b80d5ec9606495bf780a55db0c22eceefe9a0689bfdbd3111`。後續只補研究交接，保留這份證據，不重新收盤重抓或改綁已交付來源。
- EP52 shadow settlement 是既有策略的前期結算產物，未改 EP52 已錄稿、原始 calls 或發布日期。其公開發布證據仍缺，不能宣稱公開勝率。
- 100 項測試通過：run-slot、research-mainline-strategy、prepare-reveal-inputs、market-fetch、official-vm-transport。MOPS 重試另有原 collector 35 項與獨立負向測試 11 項通過：307 恢復／三次終止、headers/body 卡住、400、503、驗證頁、Location 敏感參數遮蔽。
- 使用 Claude **桌面版**既有「韭菜之聲｜週三週五研究與寫稿」任務；不另開 Chrome／新排程，不重新校準已確認口吻。

## 交付狀態

17:32 研究交接阻塞於 MOPS；以下為後續實際恢復結果。

- 18:08 原料收集階段結束：148 檔財務候選、119 檔完整、23 檔 MOPS 重試耗盡；18 份原始 PDF 成功、114 件文件缺口（含 4 份 PPT/PPTX）。缺口逐項保留，不宣稱完整覆蓋。
- 按奎叔最新裁定，正式供料預設不執行文字抽取或 OCR，直接交原始 PDF、SHA 與來源。PDF 的 `extraction_status=NOT_RUN_COWORK_READS_ORIGINAL`。
- 另找到 research 循環依賴：研究未開工即要求 `event-review-verdicts.json`、`event-forward-register.json`。改為 writing 階段綁定，research 不讀研究後裁決；145 項 builder/checker 測試通過。沒有捏造空白復盤。
- 本集 `holdings-source.md` 補既有歷史確認與未確認事項，沒有把上一集零交易延伸到本集，未改持倉 ledger。
- 18:14 直接由既有 raw 建立 `ep54/cowork/brief.research.json`，243 個輸入；builder exit 0、checker PASS。未重新下載文件，17:29 witness 保持原件。
- 18:15 status 實測 `RESEARCH_REQUIRED`、errors=[]。wrapper 舊收據保留歷史 prepare exit 1，另記 manual recovery builder/check PASS；不冒充整次 prepare exit 0。
- 18:15 桌面版原任務已收下 Code 交接訊息，AX 對話可見完整使用者訊息與新增 `Used 6 tools · 4 notes`、`Stop response`，證明已開始執行。這是實際接手證據，不是稿件完成或可錄製證據。
