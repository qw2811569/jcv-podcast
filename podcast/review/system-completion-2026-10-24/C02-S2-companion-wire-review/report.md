## 裁定

**ADOPT_COMPANION_WIRE_DESIGN_NOT_SOURCE_ACCEPTANCE**

提案完整，無須改欄位。以下定稿可供分包一致引用；不是新API、產品實作或source接受，亦不表示本輪有實測。

## 最終wire

```json
{
  "contract": "calendar-source-companion/v1",
  "artifact_ref": {
    "path": "<actual payload root-relative path>",
    "bytes": 123,
    "sha256": "<64 lowercase hex>"
  },
  "binding_ref": {
    "path": "<own B root-relative path>",
    "bytes": 456,
    "sha256": "<64 lowercase hex>"
  },
  "episode": "epN",
  "date": "YYYY-MM-DD",
  "purpose": "<B.purpose>",
  "generations": {
    "view_generation": "<handle.view_generation>"
  }
}
```

### 格式與一致性

- 頂層 **closed7**；兩ref各為closed `{path,bytes,sha256}`；generations為closed `{view_generation}`。拒絕額外／重複key、缺項與錯type。
- bytes為非負safe integer，SHA為64位小寫hex；按**原始bytes**核完整triple，不以解析後重排JSON計hash。
- root為physical repo/podcast；path沿既有contained-path規則，不能指向foreign root或以另一target冒配。
- `episode`須等於實際operation target E及own B的E；`date`須為合法日期且exact等於B.selection_date，不取代scan/end/asof。
- `purpose`exact等於B.purpose，並通過該operation既定purpose gate；不得靠字串相等免除用途檢查。
- `view_generation`須同時等於真fresh handle及B所釘G的generation。
- companion不另放profile；profile由真K驗證。issuance-v4的calendar_source原三key完全不變。

## 配對與promotion

1. 固定命名：`actualPayloadPath + '.calendar-source.json'`，不移除原副檔名。draft使用draft實際path及其sidecar；final使用canonical實際path及其sidecar。
2. 各fixed witness target、scan JSON、scan MD各自配對；不得共用一份latest/run/alert companion。
3. checker前固定draft payload及sidecar的**兩份raw pins**。true checker必須檢查這同一pair及原有內容義務，不是只驗hash或companion。
4. checker執行／await在最終leaf外。promote不得拿「checker曾成功」當lease。
5. 最後fresh leaf重讀同一exact checked pair、own B及全source refs，通過後才做既有transaction的同步promotion。
6. final sidecar只容許 **artifact_ref.path的語義值**改為canonical；artifact bytes/SHA及其餘來源欄不變。這不表示draft與final sidecar原始bytes或hash相同。
7. 不宣稱兩次rename天然原子；partial與恢復沿原transaction／own locks。半對不得消費；source invalid後不得把無效結果洗回canonical。

## checker與CLI界線

- checker零寫：不補companion、不prepare、不補PIN、不發布、不promotion。成功與失敗均如此。
- Root所選CLI整組採用：先由原operation selector解析實際E，再比context E；context不選集、不解除排程／日期門。
- source與target不同E時，各核own B／registry／purpose及range，不借target B替source背書。
- 每process仍取真K private handle；protected effect前全fresh。companion／CLI JSON均非brand、授權或lease。
- 新branch或bound target遇缺件、partial、漂移、錯配必critical，不補值、不降legacy。只有真無owned bound evidence且未選新branch才保原legacy。
- C14 **RAW_FIRST／consumed retry先分類、原no-write義務不退**，不得為companion提前prepare或寫witness。

## 有限驗證義務

仍須交付：正常pair；draft→final僅允許上述path轉換；多target各自配對；missing／drift／foreign及錯B/G/E/date/purpose拒絕；checker兩結果零寫；await後漂移在下一protected effect前阻斷；partial不接受半對；RAW_FIRST／consumed retry不新增寫入。

以上是待實作驗證義務，不冒稱本輪已證。41 existing、43 rows、90最低groups、金融尺及fullS2驗收界線不變。

