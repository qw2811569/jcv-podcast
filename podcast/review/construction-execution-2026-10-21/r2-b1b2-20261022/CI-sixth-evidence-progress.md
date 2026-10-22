# CI6 原始證據（進行中）

來源固定 ee1f967dab3a0c369d6616fac52178a30d437eaf，tree0240d39c147d5af62b3932a96d60eb41e0b1a966。此分支只保存原件，不改來源或觸發另一輪CI。

operator119916335004／runner115 已完整成功；原G1 consumer核對7721列／841294266bytes同tree。18次Python全OK／零skip，含trust56及typed72；各層套件重疊，不加為unique或native到端。15:59:06UTC原生收尾憑證移除／scratchEmpty／PID0，後續Friday開始。

Friday119916334984／runner116、Bug45119916335388／runner117也已完整成功；各自原G1 consumer核對7721列／841294266bytes與同一來源tree。兩份原始job API、run API、log及checkout/tree收據均保存。Friday於16:17:25UTC、Bug45於16:29:43UTC自然收尾，憑證移除／scratchEmpty／PID0；fast由既有控制器自然接棒，沒有重派／手動register／停worker或移除鎖。

10/23 00:52（台灣）：fast119916335684／runner118已完整成功。四job均由原G1驗證同tree；未改動的native trust完整CI consumer已在Root保管的原始API／log／workflow上通過（`CI-sixth-native-consumer/root-receipt.json`）。38次Python計數分屬不同且重疊的suite，不合計成unique或native到端；整輪只保留consumer明許的真EP63資料缺席案例，不宣稱整輪零skip。

16:49:34UTC原生P3清場完成，MainPID0、credentialsRemoved、scratchEmpty；GitHub registry讀回115／116／117／118皆已移除，無P3 runner。unit本身原生ActiveState為failed，原件照存，未reset／停worker，也不將此狀態當作已成功job失敗。CI碟可用94,238,572,544bytes。

完整同版CI6與清場已接受，詳`CI-sixth-native-consumer/final-ci-acceptance.json`。staging apply／fresh restore、operator-release雙審、手機與formal均仍待各自原gates；本分支不宣稱已完成這些層級。
