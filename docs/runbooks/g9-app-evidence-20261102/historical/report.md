# 素材試行原生頁：本輪唯讀續查

結論：原生頁全文讀回與比較頁同步仍待原件；本輪沒有重試模型、換會話或消耗剩餘 Artifact 操作。

- Moli 1.1.19 讀既有素材頁，只取得「Sign in to view this page」登入頁；exit0 不是素材全文讀回。
- opencli 1.8.3 原生 doctor：daemon 在19825運行，extension 未連、connectivity failed；exit0 不是已登入UI可用。先前直接 GET/status 的 HTTPError 未留status，保為未分類，不能拿它判主機故障；改由受支援doctor核可用性。
- 原CSE唯讀metadata200／active／idle；完整讀到原prompt454與最後result474、next_cursor=null。最後仍 provider reasoning_extraction／is_error=true，沒有後續成功成品。第一次從cursor454漏掉prompt，另從453補齊同原件；兩次都是事件GET，沒有重送prompt或增加模型執行。
- 本輪0模型／新session／Artifact publish/read／Source執行／登入權限設定變更。既有11次Artifact操作保留，剩2次未動。原同CSE兩次服務拒件與停止重試裁定保留。
- 產品、獨立tests、catalog、四內容來源與JSON/Markdown兩輸出共9檔本輪逐bytes/SHA仍exact；三工作樹HEAD/index與原回執exact。這是檔案唯讀核對，沒有重跑已凍suite或pilot。

下一步由Root沿既有已登入Browser Bridge／受支援原服務body取檔能力接續，先取得真全文，再用既有readback-existing-page.md的精確patch與原剩餘2操作同步比較頁。不得用作者HTML冒native全文、把登入頁當素材內容，或另開模型繞過拒絕。完整Desktop／正式／手機／自然製稿仍分帳。

原件：[Root裁定](root-disposition.json)、[Moli回執](moli-receipt.json)、[實讀登入頁](moli-stdout.md)、[Browser Bridge doctor](opencli-doctor-stdout.txt)、[原CSE含prompt的當前事件](../native-artifact/continuation-readonly-20261028/observation-002.json)、[保全與凍版核對](protected-before.json)。
