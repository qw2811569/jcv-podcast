# Claude 網頁版主要入口

本人本輪回答原文：「claude網頁版」（U27）。主要使用路線改以Claude網頁版，未來桌面相容仍保留。Mac／Windows本機資料夾不再是本輪主要完成前提；原U24及歷史桌面工單不回寫。

## 一次設定與日常使用

安裝可攜寫稿Skill並啟用網頁版雲端程式執行；連上經本人授權的私人交換區後，每集說「現在開始做Podcast」，Claude讀程式送來的當集資料和來源、研究、寫稿、自審，將原件交回程式。錄完說「錄完了該收尾」，由程式沿同集停止重寫並執行收尾。主持人仍確認交易、選稿、錄音及發布；不用每集搬檔、判SHA或跑checker。

這是待接通的交付目標。原0.3 Skill只有安裝包驗收，尚未安裝、未接packet producer／transport／adapter；不能把兩句入口寫成已自動可用。新web-primary版本沿既有Skill與既有generic Cowork inbox／受信任交付，不另造第二套收件平台。

## 本輪實讀官方能力

- [Skills官方說明](https://support.claude.com/en/articles/12512180-use-skills-in-claude)：網頁版可透過Customize → Skills → Create skill → Upload a skill加入ZIP；需要Code execution and file creation啟用。這證明產品支援，還不是本人帳號已安裝。
- [Google Workspace connectors官方說明](https://support.claude.com/en/articles/10166901-use-google-workspace-connectors)：Drive可取文件、上傳檔案、保存Claude生成檔；需有實際connector及程式執行能力。組織啟用、目前對話啟用與實際檔案權限必須分別讀回。原件應保存UTF-8 bytes、metadata與server讀回，不把Google Docs轉換後的文字當原檔bytes。
- [GitHub integration官方說明](https://support.claude.com/en/articles/10167454-use-the-github-integration)：可選repo文件加入對話／Project並Sync。用來取得方法與研究版本；日常原件投稿仍沿程式的既有受信任收件路徑，不把Project已加入檔案當自動投稿證據。

這三頁已於本輪實開全文。先前真Cloud帳號能力快照顯示19個enabled Skills但沒有Podcast；Drive／Notion組織已配置、該Cloud對話未啟用。這是當時快照，不能直接斷言本人現在的網頁對話也相同。可用原生工具先做只讀能力/授權範圍盤點；無安裝/設定能力時保留具名UI步驟，不請本人找不存在的Allow。

## 工程接線與驗收

1. 程式由真registry／source freeze提供集數、日期、星期、階段、同版來源及原修訂額度；網頁session不猜，不重置額度。
2. 私人交換區與讀／寫範圍由既有provider／trusted actor接線，native讀回真folder/file ID與本人帳號權限；外部帳號credential不搬到開發機。
3. Claude在網頁端讀到本集真原件、交原件；程式計算hash、產submission及收據，保留CLAUDE_APP_DECLARED_NOT_INDEPENDENTLY_VERIFIED來源標記。原A/B比較有intent時仍守兩臂/本人採用，不能以網頁版為由繞過；沒有比較意圖的normal flow沿既有generic inbox，不強迫套已錄EP65 pilot。
4. 正例須一個真未錄集讀包→稿件→server回收→當版gate；負例須錯集/錯包/來源改動/重送衝突/舊subject及nonce/recorded marker都被拒，換session不加額度。
5. 本輪C08-R1假source-chain及legacy回歸仍REJECT，已隔離並恢復原程式；web-primary需求不是對舊RED的豁免，新的設計不得沿用被拒的v2自述證明。

原生互動導覽維持同一私人URL：[成品導覽](https://claude.ai/artifact/JwKwfRgV3kDdDZZMWNjYeC)。Version2已真發佈/讀回，尚未驗native viewer；依U27更新主要入口文字是下一步，不宣稱runtime已接通。
