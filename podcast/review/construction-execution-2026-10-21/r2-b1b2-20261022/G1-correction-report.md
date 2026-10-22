# G1 原始 witness consumer 修正

Pi G1-B1/B2 的原 consumer 反例已真重現：缺所有新 witness、矛盾的 bytes/SHA 均曾被收。修正後同點分別拒 CI_WITNESS_INCOMPLETE／CI_CHECKOUT_FULL_TREE_MISMATCH，見 G1-Pi-counterexamples-before.json／after.json。

_ci_checkout_witness 現在逐筆驗原生指定 step 的唯一 header／完整六欄 rows／唯一 seal，嚴格綁 API job/run/attempt/check_run_url、source／actual merge head／parents／tree、兩個 projection、source 的全部 rows、count/bytes/digest與bounds。數字ID拒bool；check-run與job ID不同的正例也通。支持真 gh prefix 與本輪GitHub連接器唯讀觀察到的原生API timestamp/BOM/Run group/postcleanup格式。跨step/job/attempt、截斷、重複、缺／多row、換序而seal不符、錯API對映／row bytes／SHA全部拒。

四job原有完整tests/timeouts/checkout行為不改；M1整段原body exact prefix及新完整body pin保留。新一輪Root測試50 PASS/0skip，六production source前後相同，見 G1-final-root-receipt.json 與其獨立raw。這是source/component，真CI/loaded50仍未跑。

一份未發布的中途49案收據所指log曾被後一次50案重用；原收據留存但第一entry不可作接受證據，G1-intermediate-receipt-correction.json明列不相符hash與替代原件。該收據第二entry的F5portable152 raw仍逐byte合SHA。沒有重建不存在的舊log。

G1目前Root修正完成，送Pi及獨立Claude窄複審；不以舊版Claude G1接受取代此新差分審。F5尾段仍三個真RED，F6兩檔source已Root/Pi/獨立Claude窄接受，均非NativeSession或operator-release。
