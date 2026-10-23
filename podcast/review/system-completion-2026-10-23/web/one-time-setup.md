# Claude 網頁版一次設定

先完成這三步；日後每集不用再搬檔。你的答覆「還沒設定／不確定」已保留，目前沒有把帳號當成已接通。寫稿安裝包已通過21項測試與Pi獨立重建；資料交換與真網頁收稿仍在接線。

1. 開啟 Claude 的 **Settings → Capabilities**，開啟 **Code execution and file creation**。個人帳號走此入口；Team／Enterprise 若由組織鎖定，需要組織管理端啟用。[官方說明](https://support.claude.com/en/articles/12512180-use-skills-in-claude)
2. 到 **Customize → Skills**，按「＋」建立自訂 Skill，選 **Create skill → Upload a skill**，上傳 [jcv-podcast-writer-0.4.0.zip](jcv-podcast-writer-0.4.0.zip)，並開啟「韭菜之聲寫稿入口」。ZIP已備妥，不用自己整理資料夾。[官方說明](https://support.claude.com/en/articles/12512180-use-skills-in-claude)
3. 到 **Customize → Connectors** 找 Google Drive，依畫面連接你要使用的 Google 帳號；回到實際要製稿的對話，在輸入框旁「＋」的 Connectors 確認 Google Drive 已開啟。連上帳號與在這個對話開啟是兩件事。[官方說明](https://support.claude.com/en/articles/10166901-use-google-workspace-connectors)

帳號開關需要在你登入的Claude網頁操作；本開發對話與Claude雲端工單的能力快照不能代替。完成設定後，程式還要核私人交換區、同版來源讀取與三份原件寫回，驗過才算接通；目前不用自行建立或逐集搬動稿件。

接通後，每集說「現在開始做Podcast」；錄完說「錄完了該收尾」。交易事實、採用、錄音與發布仍由你確認。尚未接線時，Skill應明確回報待接線，不能宣稱已完成製稿或收尾。

先看成品操作可開 [Claude 私人互動導覽](https://claude.ai/artifact/JwKwfRgV3kDdDZZMWNjYeC)。目前是網頁主要入口Version3展示；按鈕操作示範資料，不會改正式稿件。
