# W09 AI 學習心得

本週實作 `GET /api/courses`：分頁（page、size）、篩選（department）、關鍵字搜尋（keyword），並把 JOIN 與固定條件抽到 PostgreSQL VIEW `v_course_details`，最後用 `EXPLAIN (ANALYZE, BUFFERS)` 驗證效能。以下數字都是我在本機（PostgreSQL 18，10 萬筆測資）實際量到的。

## 1. AI 產生的 SQL 如何避免 SQL Injection？

使用者輸入的值（`department`、`keyword`、`size`、`offset`）一律用 `%s` 參數化查詢，由 psycopg 把值和 SQL 分開傳給資料庫，所以輸入內容只會被當成資料，不會被當成 SQL 語法執行。例如 `keyword` 是先組成 `%Web%` 當作參數傳入，而不是用 f-string 拼進 SQL。

動態組出來的只有 `WHERE` 的片段（`"department = %s"`、`"name ILIKE %s"`），這些字串是程式裡寫死的，不是使用者輸入。排序固定用 `ORDER BY id`。要注意 `%s` 只能代表資料值，不能代替欄位名稱或資料表名稱，所以如果之後要開放使用者指定排序欄位，必須用白名單（例如只允許 `id`、`name`、`credits`），不能直接把輸入拼進 `ORDER BY`。另外 `size` 用 `Query(..., ge=1, le=100)` 限制範圍，避免一次要太多資料。

## 2. 為何 VIEW 不一定比直接查 TABLE 快？

VIEW 只是儲存在資料庫裡的查詢定義，不是快取，查詢時 PostgreSQL 會把它展開成等價的 SQL 再做最佳化。我用同樣條件比較：直接查 table 的 `Execution Time` 約 44.1 ms（`Seq Scan`），查 VIEW 約 43.6 ms（`Nested Loop`：先用 `departments` 的 index 查一筆，再 `Seq Scan` courses），兩者幾乎一樣。多出來的 JOIN 只花不到 0.1 ms。真正影響速度的是 index、WHERE 能不能利用 index、資料量和 OFFSET 大小，而不是有沒有包成 VIEW。

## 3. 哪些查詢邏輯適合放 VIEW，哪些適合放 FastAPI？

適合放 VIEW 的是「固定、可重複使用的資料定義」：這次放的是 JOIN `departments` 取得 `department_name`，以及 `is_active = TRUE`（停用課程不應該被任何 API 看到）。這樣多支 API 共用，要改規則只改一處，也能只授權 VIEW 給 `dev_user`，不開放底層資料表。

適合放 FastAPI 的是「每次請求不同、跟 HTTP 有關」的部分：解析並驗證 query 參數（page、size、department、keyword）、動態組合 WHERE、計算 offset 與 `total_pages`、組成 JSON 回應，以及登入驗證與授權。VIEW 不會自動幫你做分頁、篩選或搜尋，這些仍然由 FastAPI 傳條件給資料庫執行。

## 4. 當資料量增加到 100 萬筆時，OFFSET Pagination 可能發生什麼問題？

`OFFSET` 要先走過前面所有資料列再丟掉，所以頁數越深越慢。我在 10 萬筆資料上測試：第 1 頁（`OFFSET 0`）只要 0.044 ms；`OFFSET 90000` 雖然也只回傳 10 筆，實際卻掃描了 90010 筆，花 15.6 ms、讀取 1097 個資料頁（第 1 頁只讀 3 個）；用 Keyset（`WHERE id > 90000 ORDER BY id LIMIT 10`）取得同樣 10 筆只要 0.041 ms，因為直接從索引跳到起點。

如果資料增加到 100 萬筆，深頁需要掃描的列數大約是 10 倍，延遲會跟著明顯上升，同時也會增加資料庫負載。OFFSET 的另一個問題是資料有新增或刪除時，頁面內容會位移。Keyset 對大量資料和無限捲動比較適合，缺點是不能直接跳到第 N 頁，而且複合排序時要設計對應的 cursor。

## 5. 本週 AI 產生的程式碼中，自己發現、修正或驗證了哪些問題？

- **編碼錯誤**：在 psql 視窗貼上含中文的 `INSERT` 時出現 `invalid byte sequence for encoding "UTF8": 0xb5`，資料表是空的。原因是視窗送出的是 BIG5，不是 UTF8，改成 `SET client_encoding TO 'BIG5'` 後才成功（一開始 AI 給的設定方向是錯的，實測後才修正）。
- **權限**：用 `postgres` 建立的資料表和 VIEW，擁有者不是 `dev_user`，所以必須 `GRANT SELECT` 給 `dev_user`，而且 VIEW 只授權 VIEW，不授權底層資料表（API 最小授權原則）。
- **驗證邊界情況**：測了超出範圍的頁數（`page=99` 回傳空的 `items`、不報錯）、空字串 keyword、不存在的系所、`size` 超過上限會回 422。
- **驗證 VIEW 有生效**：改用 VIEW 前，`department=CS&keyword=Web` 的 `total` 是 3（含停用的「舊版 Web 設計」），改用後變成 2，`keyword=停開` 變成 0，也多了 `department_name` 欄位。
- **不盲信「VIEW 比較快」**：用 `EXPLAIN` 實測發現 table 和 VIEW 幾乎一樣快；加 index 後用 `code` 查單筆，從 `Seq Scan` 約 7.4 ms（讀 944 頁）降到 `Index Scan` 約 0.055 ms（讀 4 頁）。同時也看到 `ILIKE '%關鍵字%'` 掃全表要 44 ms，而且前面有 `%` 時一般 B-tree index 幫不上忙。
- **看懂 EXPLAIN 輸出**：第一次執行會多出 `Planning: Buffers` 兩行（規劃器第一次讀系統目錄），第二次才是穩定數字；也注意到 `actual rows=2` 和預估的 4428 差很多，才發現測資的條件組合幾乎沒有重疊，不能代表真實情況。
