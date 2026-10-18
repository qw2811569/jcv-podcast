# Claude app 資料入口核對

核對日：2026-10-18(Sun)。官方[Google Workspace connectors](https://support.claude.com/en/articles/10166901-use-google-workspace-connectors)列出可閱讀Docs、Sheets、Slides、PDF、影像與Office檔案，並說明Drive讀取只擷取文字。該頁未證明可由Drive connector解開任意ZIP並重驗內部SHA。

推論與驗收界線：B3的Drive ZIP上傳與完整下載SHA讀回只能證明儲存傳輸；Claude app能否實際取件、解壓、驗原manifest與來源、依Skill讀完整資料仍須真app收據。沒有證據時保持PARTIAL，不能把upload success寫成寫稿入口接通。

官方[Upload files to Claude](https://support.claude.com/en/articles/8241126-upload-files-to-claude)與[Create and edit files](https://support.claude.com/en/articles/12111783-create-and-edit-files-with-claude)對聊天上傳、專案檔案及檔案產生的限制分開說明；不把某個上傳上限當Drive ZIP可讀證據。實際入口仍以本人已連線app、當次工具能力與實測檔為準。
