## 裁定

- **SOURCE：REJECT（本票必交證明未閉）**，不把19PASS升為整票source接受。
- **一次正常native trial：NO。** 目前仍 **NOT_RUN，count 0**。
- 本版兩個核心body修復可具名確認，但不等於可執行subject已接受；舊兩票REJECT不變。

本次已讀所供兩產品、工單、raw及YAML全文；0工具／執行／寫入／派工。

## 原兩個P1已實質修正

**exception未reap：已修到body。**  
正常與launch／monitor exception都由finally呼叫同一`finalize_owned`；包含direct `Popen.wait`、已證own descendants逐PID `waitpid`、residual及unknown-adopted census。結果收集不再因exception留下空groups；單stream失敗仍收其他stream，receipt-file失敗仍嘗試log出口。

**parent僅PID：已修正。**  
`discover_owned`現在核同次table內parent的start_ticks與saved identity，provenance保完整parent／child；有限identity正反例也對應此修法。

原group7後再raw／receipt故障的測試，實際保primary7與secondary，這項不再沿用上一票未修指控。

## 剩餘阻點是具體握手，不是泛化OS風險

`test_finalizer_real_normal_and_monitor_fault`在：

```python
point == "after_discover" and grandchild檔存在
```

便release；fault版更立即拋exception。**檔案存在不代表該grandPID已被該次discover納入owned。** 最後只assert「某組有provenance」，不能補證release前已記該孫程序的身份。

孫程序又在release後才執行setpgrp／setsid，沒有轉換完成ack及OS身份核回。因此matrix不能證「已追蹤、已跨PGID/SID後發生monitor fault」；可能只測到逃逸前cleanup。原另一個cross-PGID/SID正常案可保，但不能拼接成這個故障序列。

**其中「provenance確認後才release」是工單明示交付，不只是額外嚴格解讀。** post-escape fault的證明亦須維持held。construction report所稱「provenance-confirmed handshake」超過實碼所證。

## 最小可驗下一步

下一具名有界方案可先限 **selftest握手修正**，不預設再改supervisor：

1. 讀grandchild檔的**確切PID**，等該組provenance含此PID／start_ticks及matching parent身份，才release。
2. 孫程序完成setpgrp／setsid後寫ack；observer核同PID/start_ticks與實際新PGID／SID，再於下一monitor注入故障。
3. 同一matrix保正常與故障：三direct結果、該孫PID實際adopted reap、residual／unknown空、foreign身份不變、完整streams／receipt由log重建。正常仍須成功，不只增加拒絕案。

這不是要求真PID重用或全OS惡意隔離。若修握手後暴露body缺陷，再依真負件定最小hunk，不能先假定會過。

## 證據／試行界線

原17methods保留，加2methods，final **19/19、exit0、60.668s**成立；dev2的label RED保留，不能改稱當時PASS。但它們沒有跑真12檔Node suites，也未證account放行或native平行。

本票 **3dev＋final已用盡**，本裁定不授重跑。feature commit可審可退不等部署，但也不能代必交proof。補證同版經Root接受後，才重新裁一次試行；屆時仍只能是既有P3單job／2CPU4G／三固定組／完整log與guest清場，不改VM、runner、metadata或required4。