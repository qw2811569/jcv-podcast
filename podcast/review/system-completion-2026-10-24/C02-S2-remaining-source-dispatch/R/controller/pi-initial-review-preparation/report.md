**裁定：REJECT；source有實質缺陷，14最低groups的proof INCOMPLETE。** 僅原4prod／4tests一次修正map；R1須Root另授，不授施工／重跑。

1. **F38 `prepare-friday-release:725起`**：`sourceEffect(()=>freezeRunner())`包住default的`spawnSync`及整段child等待；父持source鎖，child又要取K leaf，可遭BUSY拒絕。須拆真start、等待及回來後receipt，不能長leaf。`retireRevisionFreezeOutputs:317起`直接unlink未守；comparison child漏context，失敗又直接append背景receipt。

2. **F20/F21 `card-job:1370–1390、1953–2013`**：generation owner accounting先atomic、後取leaf；continuation marker、prompt append亦在外。startGuard→K3 start→同步onSpawn→persist→persistState會**nested leaf**，可真spawn後bookkeeping失敗。須以同一次leaf完成start及同步記帳、不重入；initial/budget/pending/post-response各actual寫入分別閉合，保原cap與C06 attribution。

3. **F22 `card-job:2180–2209`**：await import後archive、candidate promotion、human receipts仍直接寫，未在同步leaf採用。補原兩群及readback，helper唯讀，不以persist守住後續state冒canonical已守。

4. **required/public路由**：release／selection API缺handle直接legacy；card CLI未接closed4，外層owner/seal/lease可在內部source核驗前寫。freeze CLI零flags不查residue。補所有API/CLI、partial、existing/check早返；真無bound evidence才legacy。release/selection不能只信傳入真handle，須核本operation E/date/purpose/actualrange及own immutable B。

5. **F39/F40/F41**：snapshot rename、direct／caller issuance、JSON/MD report雖新增leaf，但缺closed7、exact來源重讀、partial/readback。selection existing／legacy早返未核K；preview保持唯讀，不把它當freeze成功。補四入口實際effects，保真clock、published/consumed及原金融門。

6. **transport／typed**：JSON.parse後看keys未拒raw duplicates，freeze仍indexOf漏repeat/type。issuance catch包`ReleaseBlocked`、freeze/selection CLI只印message；card catch可轉INPUT_BLOCKED或再次persist失敗state，甚至新Error遮原cause。source-critical及K3 cleanup須先原樣上拋，不能寫FREEZE_FAILED／背景receipt或重購；ownlock cleanup另帳。

**證據界線：**8 blobs只證交付版。226/62與browser歸因僅自述，不能認定全FAIL同因，亦不推未跑。新增partial解析／source regexp不是normal、spawn或雙OS證。未回dev/final raw、before/executed/after、14群normal／兩OS counters、pair/readback/cleanup原件；seed pins不可補。所有92／43／90/fullK2/C14/CI/native/formal門仍held。