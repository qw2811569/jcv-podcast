# 本人要求Claude接手原生介面預覽交付

本人原話：「你呼叫claude讓他處理，其他repo都可以就你這裡不行」。不要只重述Pi前次的Browser Bridge／Mac launcher限制就結案。你是實際被派工的Claude，請查找其他repo真實成功的原生Artifact接法，在可用且已批准的既有入口完成此新預覽。

工作樹P3=/home/chenkuichen/app/jcv-podcast，開發host jcv-code-dev。先讀共用AI_CONTEXT並check，環境PASS才操作；不得猜Mac／VM。這是介面預覽原生發布授權，不是正式runtime部署授權。

## 輸入
- `podcast/review/production-interface-preview-2026-10-09/preview.html`：已render及測過，自包含HTML，四頁籤、情境、演示表單與說明。全部DEMO，無外部請求，不送交易／Notion。
- 同目錄`claude-native-prompt.md`：作品標題／private及原生讀回契約。
- 同目錄`README.md`、`native-status.json`：目前觀測及檔案。前次只查opencli doctor/profile與既有interactive的Linux拒絕，**尚未真正請Claude自己查其他成功路線**。
- P3 `podcast/wednesday-artifact.md`及`podcast/cowork-workflow.md`：既有原生建立／讀回紀錄，供能力接法參照，禁止覆寫那份作品。
- P4 `/home/chenkuichen/app/jcv-courses`：可只讀AGENTS/CLAUDE入口及原生Artifact成功紀錄／相關腳本，按實際檔案定位，勿全repo廣搜素材。P1 `/home/chenkuichen/app/test/scripts/launch-claude.sh`及其現有native入口也只讀。不得修改外部checkout。

## 目標
1. 查明跨repo成功案例的實際transport、工具／參數、執行環境與回執，分清目前可用和歷史。若你的工具集有原生Artifact工具，優先直接使用，不能因Pi看不到便推論你也沒有。
2. 標題「韭菜之聲｜主持人工作桌・互動預覽」先查本人既有同名作品；唯一本人作品續用，確證無才建，多份／權限未知停下。新作品預設Only you/private。禁止修改週三產業地圖或課程Artifact。
3. 上傳／原生發布既有HTML並原生read回actual ID、平台完整URL、version、ownership/private及正文，核四個頁籤／DEMO警語／使用說明。互動能力可驗則真驗，不把本機Playwright當原生互動驗收。
4. 確認成功才把P3同目錄`native-status.json`窄更新為complete；增加`claude-takeover-report.md`，含真路線、操作結果、URL/readback及仍未驗範圍。正文格式可能轉換時記實際hash或差異，不假稱逐byte一致。
5. 沒有原生成功入口時，留實際查過的跨repo證據與具體缺項；不要偽造URL、把HTML／截圖當Artifact、只說「工具不可用」或要求本人重做已可發現的調查。

## 邊界
- 只可寫P3這個preview目錄的status／report／必需預覽材料，不改已簽SPEC或其他review原件；不改EP稿、registry、排程、GCP／正式host／Notion。
- 模型走現有訂閱launcher，不新增付費API／credits／自動fallback、不再派其他模型。原生Artifact發布不是模型API，也不能抽OAuth當通用模型API。
- 不讀取／輸出／搬動credential或token，不繞launcher；若成功路線需要P2改wrapper，先報具體需求，不越權改外部repo或用uname偽裝Mac。
- 不為通過驗收公開催件或新開server。外部登入缺少是可如實報的阻擋，但先完成本人要求的跨repo調查與可用原生工具嘗試。

stdout請直接交實際結果／URL與證據範圍。不要冒稱完整完成，私有分享與正文均未readback不能寫complete。
