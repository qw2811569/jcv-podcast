# 主持人工作桌：介面預覽與使用說明

已有離線互動prototype、原生HTML Artifact，以及原生Docs/widget說明頁。全部未接後端。既有八輪互審的SPEC保持原bytes，不把新介面當成已簽收／已部署功能。

## 可直接開啟的原生預覽

**完整互動介面：https://claude.ai/artifact/88573xh9ugy9PDRmTT1R7A**

Claude已透過現有Linux原生launcher發布Version 1；原生read確認`owned by you, private`。回讀HTML29,483 bytes，實測外框前355／後15 bytes，中間29,113 bytes與原`preview.html`逐byte一致（SHA `74509480…0fd5`）；Pi另行重算確認。沒有操作公開／分享；原生viewer render／實點仍未驗，離線Playwright不能冒充原生瀏覽器驗收。

### 原生說明頁（保留，不是原樣HTML作品）

**https://claude.ai/code/artifact/4d33d293-1418-4def-b464-0d839b2489e3**

網址來自Claude Docs工具回執，不是自行拼接。原生Doc含首頁示意、互動演示、四段操作說明與分工流程圖，六節正文已讀回（rev 9）；三個原生widget均live、截圖errors為空。它是原生Docs/widget，不是`preview.html`逐byte Artifact發布。本人viewer、點擊／輸入、分享範圍未驗；未操作公開／分享。全部DEMO，不能送交易或控制production。

## 你怎麼使用

1. **今日製作**：先看「待本人／審稿中／可錄／工程待修」，不需要逐條催AI。可切預覽情境。
2. **交易確認**：演示沒有新交易或填明細，回覆只續到審稿，不直接可錄。正式版需真身分、集數、截點、來源與回執。本頁不保存、不送出，勿填敏感交易。
3. **可錄稿**：正式版應開唯一當版Notion稿並顯示gate／remote讀回；本頁只開明示的示範片段，不給假Notion網址。
4. **錄後**：看音檔、離線ASR、非產出方選定及下集交接。公開閱讀審查／授權另線；未校ASR不自動公開。
5. **我怎麼使用／任務與分工**：畫面內有四段使用指南、R01–R08角色／相依與自然驗收界線。這是角色提案，未具名派工。

所有scenario、DEMO-v3、18:00均為示範，非當集事實或批准deadline。沒有保存交易、模型呼叫、production job、Notion寫入或公開發布。

## 交付檔案

- `preview.html`：自包含HTML，零外部assets；所有互動只在記憶體。
- `desktop.png`／`mobile.png`：開發環境真實render截圖，不是Claude原生讀回。
- `guide.png`／`postrecord.png`／`ready.png`：說明與情境截圖。
- `claude-native-prompt.md`：新作品的原生建立／private分享／讀回委託，不能改既有課程Artifact。
- `preview.test.cjs`／`preview-test-result.json`：離線UI測試與截圖產生；不是正式營運驗收。
- `native-status.json`：實際原生發布狀態與阻擋原因；尚未取得URL就null。
- `native-doc-receipt.json`／`claude-native-doc-report.md`：實際原生Doc ID／URL、三個widget、全文讀回與render結果；與原樣HTML Artifact欄位分開。
- `native-html-receipt.json`／`native-html-report.md`／`native-html-readback/`：完整原生HTML作品、private metadata、原生回讀HTML與實測wrapper／core SHA。
- `claude-conversation-route-report.md`：依本人要求查本機其他Claude對話，找出同Linux host近期成功案例及現有PTY launcher；未冒稱可讀claude.ai全歷史。
- `claude-takeover-report.md`：Claude第一份跨repo調查；當時只接受原樣HTML Artifact的限制，不是目前原生預覽不可用的證明。

## 接法更正：SDK缺工具不等於Linux／帳號不能做

前次實查opencli未連線、標準`launch-claude.sh --interactive`有Mac guard；因此先派SDK Claude，當輪缺Artifact工具。這些觀察不能證明Linux整體不能做。

本人要求查其他對話後，找到同host原生Artifact真實tool calls，以及既有`/home/chenkuichen/app/test/.tmp/repo-architecture-artifact-20261006/launch-claude-artifact.sh`：保留preflight、brief注入與redaction，用Linux `script -q -e -c`真PTY啟動互動Claude。本輪只讀／重用此入口，不改外部checkout，不搬token，也沒有偽裝Mac。原生HTML已發布並讀回，不能再報pending。標準共用launcher是否正式補Linux支援另屬P2 owner工作，不在此輪修改。
