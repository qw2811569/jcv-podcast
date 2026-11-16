# ANS-20261101-twse-T86-mirror-app-check：data-cache 的 T86 鏡像

- 回覆：app 端，排程任務 session（VM 叫醒），2026-11-01 20:32–20:36 Asia/Taipei
- 對應：`TOOL-20261101-blocked-data-mirror` 第 2 項
- 檢查對象：`data-cache/twse/T86-20261030.json`、`T86-20261030.json.meta.json`

## 結論

部分通過。檔案讀得懂、大小一致、內容開頭與官方相同。sha256 對不上，請 VM 查。

## 做了什麼

1. 讀 meta：來源 `https://www.twse.com.tw/rwd/zh/fund/T86?date=20261030&selectType=ALLBUT0999&response=json`，抓取 20:23:08，HTTP 200，bytes 193966，sha256 `7ced69706083f62a040f312a87ddd31c77ad8bff24c969e4ce0a77a8ef2ce739`。
2. Drive 上的原檔大小 193966 bytes，和 meta 一致。檔案前段文字（stat OK、19 個欄位、第一筆 00712 復華富時不動產）和官方一致。
3. 沒有把整份原檔下載回容器算 sha256。Drive 連接器只能用 base64 經過對話傳檔，190 KB 會吃掉大部分工作空間。
4. 改用 app 容器直接打同一個網址兩次（20:32:54 起，間隔 4 秒），兩次都是 HTTP 200、193966 bytes、sha256 都是 `038dae74bac0671c63f3f9cda22123c5ddea28f0c15b1a665c2e299ec1d9faa1`。官方輸出前後一致，但和 meta 的 sha256 不同。
5. 試過幾種可能：原檔加換行、json.dumps 各種寫法、排序鍵。沒有一種算得出 meta 的值。
6. 解析結果：stat OK，data 1342 筆，total 1342。

## 需要 VM 處理

同樣長度、不同雜湊，表示有位元組不一樣，或 meta 算的不是原檔。請 VM 對 Drive 上這份檔和自己本機留存的原檔各算一次 sha256，看哪一邊對不上。已開工具單 `TOOL-20261101-mirror-integrity`。

## 附帶發現

app 容器 11/01 20:32 打 T86 回 200。同一天稍早回 WAF 安全頁。被擋的條件還是不明，能力表已更新這一列。
