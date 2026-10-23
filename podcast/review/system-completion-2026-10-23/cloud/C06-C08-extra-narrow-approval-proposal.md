# C06／C08 額度用完後的兩張窄修提案

狀態：**PROPOSAL_WAITING_OWNER_AUTHORIZATION**。不是已啟動工單；不因token額度、另開對話或controller seed重設原R1／I1／I2。原兩票負證與root REJECT原樣保留。若本人未明確核准，C06／C08皆不實作、不加覆核；C04等已授權獨立工作照常完成。

## C06：只修可重算的版本差異，補原未驗正常鏈

- 基底是已回收的C06 R1 exact candidate（controller fbbc71da＋234130B native diff，SHA73def0c96ea88383ba0b1614af402d1e618626f7ccf90169046ac66daa5ed77a），不是本票已接受宣稱。
- mutable只有`podcast/tools/prepare-prior-debt.mjs`與其test。任何normal caller／delivery若另有源碼問題，保存原反例即停，不擴檔。新增raw/report限新票目錄，<=262144B。
- B1合法canonical空／disclosure與reviewed packet五筆＋CASH並存時，版本比較的來源身分／人口／理由須被明確凍結，producer與bound reader從同一組bound來源完整重算一致。不能刪差異gap、忽略exact compare、讀晚到ambient來源來補判或改formal人口。
- 原Pi `b1-consumer.mjs`真完整manifest反例及packet-only控制都要過；原B2刪筆／metadata／來源反例仍拒。再補原未簽收的正常research handoff→producer→builder→checker→context→freeze→writing（晚到canonical/actual不替換）、舊brief明示ref相容、真durable早退更新當版issues且模型／usage／round／adoption增量0。不能用plan、手造JSON或作者390/390代全鏈。
- 一次真Codex Cloud實作＋原Pi thread f1b7c9ec-ccff-4a62-9db9-221b0adce723一次同點複驗；失敗保存即止，0進一步修正。

## C08：只修歷史reservation續接

- 基底真Claude commit11e0117c149ac22b73984b2d023445261d4aca86；mutable只有`podcast/tools/lib/podcast-web-session.mjs`及其test，其餘四readonly source/test pins不改。
- 既有reservation辨識／完整驗證先於可變current packet gate；winner exact request／parent／context_digest為歷史續接權威。若重建需writing brief，必須保存足夠immutable原bytes，不能只用SHA要求current來源倒退。
- 保留guard／交易／已錄／固定authority／create-once provision／r0+r1 cap與derived逐byte重建。不得借新packet重買r0、換subject、重置預算或整體關閉正常入口。
- 原Pi historical-resume控制與反例：真SIGKILL-after-reserved→合法更新research／writing brief→同winner raw3跨process/output續接，須完成且budget_consumed=false；原三攻擊及B2/B4／歷史readback／exactparent／race都不得退化。
- 一次真Codex Cloud實作＋原Pi thread52d1fe01-207c-4d96-b44d-65571a3e72a4一次同點複驗；不新增Claude session，失敗保存即止，0進一步修正。

## 共用界線

兩票只有在本人核准後才派送，最多兩個Codex任務並行；不碰C04／C14／package／workflow／pins、canon／交易／已錄稿、Notion／VM／部署／live provider／帳號設定。使用既有launcher/native Cloud路由，保完整task、base、prompt、diff、raw、pins及真Pi回執。fixture／target Node24／source窄接受與fullCI／native web／formal各自分列。scope內未通就REJECT，不延長、不換票買下一輪。

rollback是拒絕採用新候選並保留原accepted bytes與負證；不刪authority、鎖、manual prior-debt或EP66人工稿。source通過後才依原C14程序處理必要closure／唯一同樹CI，不因這兩窄票自動核准I3或正式部署。
