# Podcast 主控傳輸錯誤恢復

本人已裁示：Root自設metadata格式錯誤不等於本人授權失效。2026-10-26的T原R1已依此完成，不再因相同主控錯誤要求重複核准。

1. 先區分source失敗、真模型final、傳輸逾時與主控parser失敗。CLI非零或空report不能直接算成模型已完成REJECT，也不能改記為零執行或零成本。
2. 從原receipt的精確session offset／prefix hash、原始公開事件與PID紀錄核對。只輸出安全metadata及公開final；thinking／工具定義／credential不落新檔。原失敗receipt與sentinel不覆寫、不清除。
3. 如果同一請求已完成final，沿原件回收；不得再買覆核。若自家parser在原生system patch階段誤停、原覆核沒有交final，使用已驗修正的parser，在原thread與原subject完成一次受控恢復，保留舊attempt與UNKNOWN成本。
4. 新receipt目錄與原同thread共用鎖分開；先核來源／prompt／runtime pins及真正idle。原生system事件採closed型別與metadata處理，不能一概當非法role，也不能為過關忽略unknown event／tool call。
5. 恢復只處理主控傳輸；不新增source修正、tests、Cloud或其他票額度。真正已完成的REJECT、封版及本人明示的硬上限仍有效。恢復再次失敗就保原件與具體阻點，不自動連發。
6. 完成要有CLI／native final／session輸入輸出三者一致；只記啟動不算完成。source接受與normal proof各自裁定，再更新原看板。

T本輪原件：[ruling](/home/chenkuichen/app/jcv-podcast/podcast/review/system-completion-2026-10-26/T-controller-recovery/ruling.json)、[原生完成回執](/home/chenkuichen/app/jcv-podcast/podcast/review/system-completion-2026-10-26/T-controller-recovery/T/run/completion-receipt.json)、[Root裁定](/home/chenkuichen/app/jcv-podcast/podcast/review/system-completion-2026-10-26/T-controller-recovery/root-final-disposition.json)。舊143及空report保留；本輪source與normal proof仍REJECT，不改綠。
