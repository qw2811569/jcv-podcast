# 四票共同交付與實際派送規則（Root）

只有實際native task收到本票author prompt時才執行；controller另經SEED_RELEASE／SUBMIT_RELEASE。final overlay中的NOT_SEED／Root尚未給seed是封稿時歷史狀態，不是叫已收到真task的作者停等。原scope／budgets及首次RED保存不變，K2/S2接受仍held。

每票只改common pins自有prod/tests；各只跑該票focused argv一次，不多跑syntax／probe／另一harness／大suite。先靜態寫齊所有既定正反義務及採證，再封完整執行版本，最後跑。執行後不再修改source；缺normal資料不捏造/改expected，實際失敗或未驗照列。不要為source候選開發的合法前置尚未accepted就自行追加修K2/K3或重開設計。

evidence唯一具名前綴：
- V：podcast/review/system-completion-2026-10-24/C02-S2-VS-V-source/
- S-A：podcast/review/system-completion-2026-10-24/C02-S2-VS-S-A-source/
- S-B：podcast/review/system-completion-2026-10-24/C02-S2-VS-S-B-source/
- S-C：podcast/review/system-completion-2026-10-24/C02-S2-VS-S-C-source/

只在自己的前綴收實際小檔原件，至少：
1 README.md：真完成／未完scope，actual-effects與normal依賴，不能fixture/WAITING冒正常。
2 execution.json＋focused.stdout／focused.stderr：實際Popen/exec argv、execPath/version/cwd、runner與實際test/child PIDs、UTC/ns、exit、timeout/cleanup動作與完整真footer。空stderr也交原空檔。分清作者與controller。
3 source-before.json／source-after.json＋executed/：每個自有prod/test完整執行版一次副本及其before/after SHA，包含K2/K3/legacybody與原P/Q共同輸入pins；執行版＝交付native source，不用只有hash替跑後改版補背書。
4 effects-census.json＋receipts/：逐自有實際phase/loop/resume/catch/target/leaf前邊界列source位置、真baseline／mutation／call／guard/error/cause/callback／前後bytes/SHA/inode或missing、實際source freshness與nextMutation0。兩OS-process原PIDs/argv/barrier/流保，case沒有跑不填PASS；較早合法writes與注入後零額外effects分開。
5 normal/：cleanup前直接保存正常原payload／B/G／companion／checker／transaction／index／journal及完整raw refs。依原具體Done交同一subject真正常API證據；跨票資料未到如實列pending，不造owner金融簽字或把舊prehistory8當seq9STOCK。
6 delivery-manifest.json：排除自身，逐實檔path/bytes/SHA；作者所有原件與source delta須在native完整diff可取，不只說存在本機。若run失敗仍交原stdout/stderr、已得partial receipt與missing清單即停。

精確 `git add --` 自有source與上述具名evidence，只有check-ignore命中的自有小證據才 `git add -f --`；無add-A、整review、secret、模型思考或大媒體。readonly原件/別票輸出不重寫，source/測試不得因此新增第三模組／共享recorder框架。

最終pipeline只由Root單writer回收四個完整diff並核權責；每票真taskID、獨立審及一次原定點修正額度各別保，沒有新Claude/作者自派Cloud/Pi/agent/VM/CI/部署/通知/金融網路API權。對candidate input的測試/接受與實際正式部署仍分帳。

