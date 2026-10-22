# CI6 原始證據（進行中）

來源固定 ee1f967dab3a0c369d6616fac52178a30d437eaf，tree0240d39c147d5af62b3932a96d60eb41e0b1a966。此分支只保存原件，不改來源或觸發另一輪CI。

operator119916335004／runner115 已完整成功；原G1 consumer核對7721列／841294266bytes同tree。18次Python全OK／零skip，含trust56及typed72；各層套件重疊，不加為unique或native到端。15:59:06UTC原生收尾憑證移除／scratchEmpty／PID0，後續Friday開始。

Friday119916334984／runner116、Bug45119916335388／runner117也已完整成功；各自原G1 consumer核對7721列／841294266bytes與同一來源tree。兩份原始job API、run API、log及checkout/tree收據均保存。Friday於16:17:25UTC、Bug45於16:29:43UTC自然收尾，憑證移除／scratchEmpty／PID0；fast由既有控制器自然接棒，沒有重派／手動register／停worker或移除鎖。

10/23 00:44（台灣）：fast119916335684執行中，已到EP65 exporter/importer步驟。完整CI6／原nativeCI consumer、staging apply／fresh restore與operator-release雙審、formal均尚未接受。
