# W01 AI 學習心得

本週建立 FastAPI 專案骨架，在虛擬環境啟動 Uvicorn，於 Swagger UI（`/docs`）測試 `/health`、`/version` 與 `POST /items`（故意傳錯型別，看到 FastAPI 自動回 422），用 `pip freeze` 匯出 `requirements.txt`，請 AI 產生 `.gitignore` 與 `.env.example`，最後 commit 並 push 到 GitHub。

- **PowerShell 不能執行 `.ps1`**：啟用虛擬環境時被執行原則擋下，AI 建議把使用者層級設成 `RemoteSigned`。這樣本機腳本可以執行，但從網路下載的腳本仍必須簽章或解除封鎖，不是直接把安全限制關掉。
- **安裝 Git 後還是找不到指令**：安裝程式會寫入 `PATH`，但已開啟的 VS Code 終端機不會重新讀取，必須關掉所有 VS Code 視窗再重開才會生效。
- **GitHub 推送失敗**：GitHub 建 repo 時多了一個 Initial commit，跟本機的歷史不相關，直接 push 會被拒絕。先 `git fetch origin`，再 `git merge origin/main --allow-unrelated-histories` 才推得上去。以後本機已經有 commit 時，GitHub 的 repo 應該保持完全空白。
- **`.gitignore` 的例外寫法**：AI 產生的 `.gitignore` 會忽略 `.env`，但要用 `!.env.example` 把範例設定檔保留下來，別人 clone 後才知道要設定哪些變數，而真正的密碼不會上傳。

# W02 AI 學習心得

本週安裝 PostgreSQL，用 `psql` 手動建立 `notes` 資料表並塞入 3 筆資料，新增 `GET /notes/{note_id}` 查詢單筆筆記，並把資料庫密碼放在 `.env`。

- **不要讓 API 直接用 `postgres` 連線**：`postgres` 是超級管理員，API 一旦有漏洞，整個資料庫都會受影響。所以另外建立 `dev_user`，只給 API 需要的權限，不用 `GRANT ALL`。
- **建錯資料庫導致 `relation "notes" does not exist`**：`psql` 開啟時預設連到 `postgres` 資料庫，而不是 `.env` 指定的 `fastapi_dev`，資料表就建錯地方了。要先 `\c fastapi_dev`，確認提示字元是 `fastapi_dev=#` 再建表。
- **有資料庫權限不代表能讀資料表**：只給 `dev_user` 資料庫層級的權限，查詢 `notes` 時仍然出現 `permission denied for table notes`，API 回 500。資料表要另外 `GRANT`，而且只給需要的動作（查詢就給 `SELECT`）。
- **PowerShell 找不到 `psql`**：PostgreSQL 的 `bin` 目錄不在 `PATH` 裡，可以用完整路徑執行 `psql.exe`、用 SQL Shell (psql)，或在 VS Code 裝 SQLTools 直接執行 SQL。

# W03 AI 學習心得

本週讓 FastAPI 同時當網頁伺服器和 API 伺服器：用 `run.bat` 以本機 IP 啟動，所有 API 都放在 `/api/` 底下，靜態檔案只開放 `.html` 與 `.css`，最後透過學校反向代理（`/s學號/`）從外網測試。

- **限制副檔名後首頁變成 403**：只允許 `.html`、`.css` 時，首頁 `/` 的路徑是空字串，也被當成不合法而擋掉，要另外放行空路徑。
- **403 訊息中文變亂碼**：回傳純文字時沒有指定編碼，瀏覽器猜錯字元集；加上 `media_type="text/plain; charset=utf-8"` 就正常了。
- **反向代理下路徑遺失學號前綴**：CSS、前端 `fetch` 和 Swagger UI 的 `/openapi.json` 都用開頭有 `/` 的絕對路徑，在 `/s學號/` 底下會直接打到學校主機的根目錄而 404。改成相對路徑（例如 `api/health`、`openapi.json`）後才正常，這是 AI 一開始沒有考慮到的部署環境差異。
- **瀏覽器快取讓修改看起來沒生效**：改完重新整理還是舊畫面，用無痕視窗，或在 F12 → Network 勾選 Disable cache，才能確定看到的是最新結果。

# W04 AI 學習心得

本週完成 notes 的 CRUD（`POST`、`GET` 列表與單筆、`PUT`、`DELETE`），用 Swagger UI 測試正常與異常情況，並把專案拆成 `routers`、`schemas`、`repositories`、`core` 分層架構。

- **刪除後新增「跳號」不是 Bug**：刪掉 ID 4 後，新增的資料是 5 而不是 4。這是 Sequence 只會往前遞增的正常行為，避免舊 ID 和新資料混淆。
- **刪除不存在的資料要回 404**：一開始沒有先檢查資料是否存在就刪除，回應不符合 REST 慣例。改成先查詢，查不到就回 `404 Not Found`。
- **同名檔案匯入混淆**：分層後 `routers`、`schemas`、`models` 都有 `notes.py`，import 路徑寫不清楚就會拿錯物件，要寫出完整的模組路徑。
- **改用 ORM 新增時缺少 Sequence 權限**：`POST` 時出現 `permission denied for sequence notes_id_seq`，因為自動遞增的 ID 需要讀寫 sequence。對 `dev_user` 補上 sequence 的 `USAGE, SELECT, UPDATE` 後，才順利回 `201 Created`。

# W05 AI 學習心得

本週請 AI 把 Moodle 教材的 MSSQL 腳本（TravelTest.sql）改寫成 PostgreSQL 的 `academic.sql`，建立 `class`、`inheritance`、`co`、`object` 資料表、預存函式 `insertClass`，以及給 API 用的 VIEW（`vd_subclass`、`vd_objectlist`、`vd_object`），再用 Swagger UI 測試側邊選單、景點列表和景點詳細資訊。

- **建錯資料庫導致 500**：API 回 500，原本以為是 SQL 寫錯，其實是 `psql` 預設連到 `postgres` 資料庫，資料表、函式和 VIEW 全建錯地方。`\c fastapi_dev` 後重新執行腳本就好了。
- **列表查詢回傳空陣列**：`vd_objectlist` 是透過中介表 `co` 把分類和景點 JOIN 起來，景點資料存在，但 `co` 裡沒有綁到正確的 `cid`，就完全查不到。
- **詳細資訊只顯示第一筆**：同一個景點出現測試時誤綁的分類，因為 API 用 `.fetchone()` 只拿第一筆。刪掉 `co` 裡的錯誤測試資料後才回傳正確的分類路徑。
- **VIEW 也要授權**：`dev_user` 讀不到新建的 VIEW，要另外 `GRANT SELECT`，而且只授權 VIEW，不開放底層資料表（API 最小授權原則）。
- **用 VIEW 取代 ORM 關聯**：把多表 JOIN 放在 VIEW 裡，Python 只要查一次，不會發生 ORM 每筆資料再查一次的 N+1 問題。
- **測試資料要對齊情境**：教材結構是旅遊景點，但我塞的測試分類偏向校務（主控台、授課等），測試時要注意查詢條件和資料是否對應同一個情境。

# W06 AI 學習心得

本週請 AI 實作 Google 登入：`/api/auth/google/login` 導向 Google，callback 驗證後把會員寫入 `member` 表，FastAPI 再簽發自己的 JWT 放進 HttpOnly cookie，`/api/auth/me` 回傳登入者資料，notes 與 subclass API 要登入才能用，最後加上 `/api/auth/logout`。

- **Callback 路徑 404**：測試 `/api/auth/callback/` 得到 404，實際路徑是 `/api/auth/google/callback`。AI 為此加了 alias，但正式設定仍應統一使用 Google Console 登記的那一條。
- **Google 回報 request invalid**：`.env` 的 `GOOGLE_REDIRECT_URI` 結尾多了 `/`，跟 Console 登記的不一樣。redirect URI 必須逐字相同，連尾端斜線都算。
- **直接打開 callback 一定失敗**：沒有從 login 開始，就沒有對應的 state 和 code，這不代表程式壞了，測試必須從 `/google/login` 重新走完整流程。
- **Callback 回 500 是資料庫權限**：`dev_user` 對 `member` 沒有 `INSERT`、`SELECT`，也沒有 `member_id_seq` 的權限。AI 把 `GRANT` 加進 `createtables.sql`，但改 SQL 檔不會改到已存在的資料庫，還是要用 owner 實際執行一次。
- **沒登入卻回 500**：原本驗證流程會先連資料庫，資料庫不能用時匿名請求也會 500。改成「先驗 JWT、再查資料庫」後，沒登入一律回 401。
- **不要用 email 識別會員**：用 Google 的 `sub` 存成 `google_sub` 做 upsert，而且 `email_verified` 必須是 true；JWT 的 `sub` 則是本系統的 `member.id`。
- **Secret 外洩**：對話中曾貼出 Google client secret，必須到 Console 輪替。`.env`、secret、JWT、cookie 都不能 commit 或寫進文件。

# W07 AI 學習心得

本週把教務系統照 EER 設計成獨立的 `academic_eer` schema（`member`、`course`、`section` 等繼承 `object`，`faculty`、`staff`、`student` 再繼承 `member`），用 Codex 產生 `vdata.sql` 大量測資（5 個系、600 門課、1,133 個開課班、750 位學生、50 位老師、10 位職員），在 `public` 建立 VIEW `eer_subclass`，並讓登入後的選單依會員 ID 載入。

- **EER 圖的畫法**：一開始關聯線中途分叉、沒標基數，子類別的主鍵也各自取名。修正成每條關聯各自連線、補上基數，子類別主鍵統一對應 `object.oid`（同時是 PK 和 FK）。
- **Codex 連錯資料庫**：Codex 沒有之前 Copilot 的對話紀錄，給的指令連到 `academic_eer_demo`，要自己改成 `fastapi_dev`。
- **BIG5 編碼錯誤**：執行 `academic_EER.sql` 出現 `character with byte sequence 0x96 0xe9 in encoding "BIG5"`，psql 把 UTF-8 檔案當成 BIG5 讀。檔案確認是 UTF-8 後，在開頭加上 `\encoding UTF8` 解決。
- **JOIN 寫法風格**：AI 預設寫 `INNER JOIN`，但我習慣 `FROM` 列出所有資料表、`WHERE` 寫 `T1.PK = T2.FK`，對照 EER 圖比較清楚，所以請 AI 改寫成 `test_wke.sql`。
- **學號全部是 s115 開頭**：檢查資料時發現測資學號都沒有依入學年度產生，用 `'s' || admission_year || right(student_no, 6)` 批次更新。
- **選單寫死 `pcid=4`**：前端固定查 `pcid=4`，`/auth/me` 也沒有回傳 `id`。改成後端回傳 `member.id`，前端用 `profile.id` 呼叫 `/subclass/pcid/{id}`。

# W08 AI 學習心得

本週理解 PostgreSQL Schema 是同一個資料庫裡的命名空間，把 `eer_subclass` 加上物件數量 `n`、新增 `eer_co`，並新增不用登入的 `/api/root`、`/api/root/co/{cid}`，把查子分類的程式抽成共用函式。

- **沒寫 Schema 找不到表**：資料表在 `academic_eer`、VIEW 在 `public`，沒加前綴時要看 `search_path`，容易出現 `relation ... does not exist` 或查到 0 筆。明確寫 `academic_eer.class` 最保險。
- **`n = 0` 的分類消失**：計數要用 `LEFT JOIN co` 加 `GROUP BY`，用一般 JOIN 的話，沒有物件的分類會整筆不見。
- **VIEW 改欄位要先刪掉**：`CREATE OR REPLACE VIEW` 不能改欄位，要先 `DROP VIEW` 再建，建完要重新 `GRANT SELECT` 給 `dev_user`。函式改參數名稱也一樣，`CREATE OR REPLACE FUNCTION` 會出現 `cannot change name of input parameter`，要先 `DROP FUNCTION`。
- **不要依賴約束名稱**：`insertClass` 寫 `ON CONFLICT ON CONSTRAINT pk_inheritance`，實際主鍵名稱不同就出錯，改成 `ON CONFLICT (pcid, ccid)`。
- **動態排序要用白名單**：兩支 API 只差在排序（`n` 或 `cid`），共用 `get_subclasses_by_pcid` 加上 `order_by` 參數。欄位名稱不能用 `%s` 參數化，所以用 `Literal["cid", "n"]` 限制只能傳這兩個值，再用 `sql.Identifier` 組進 `ORDER BY`，避免 SQL Injection。
- **終端機亂碼不等於資料壞掉**：Windows 終端機有時顯示異常，但透過 API 查回來的資料是正常的繁體中文，要以實際查詢結果為準。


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


# W10 AI 學習心得

本週替 FastAPI 加上統一錯誤格式（Exception Handler）、每個請求的 Logging Middleware，並用 `BackgroundTasks` 在回應送出後以 psycopg `AsyncConnection` 非同步寫入 PostgreSQL 的 `api_sessions` 與 `api_logs`。以下結果都是我在本機實測的：`/courses/1`、`/courses/0`、`/courses/abc`、`/courses/999` 分別得到 200、404、422、500，並在資料庫記成 INFO、WARNING、WARNING、ERROR。

## 1. Middleware 與 Exception Handler 有何差異？

Exception Handler 只在「發生例外」時被呼叫，工作是把各種錯誤（`HTTPException`、參數驗證失敗、未預期的例外）轉成同一種 JSON：`{"success": false, "error": {"code", "message"}, "request_id"}`。Middleware 則是每個請求進來和回應出去都會經過，不管成功或失敗，所以適合做每個請求都要做的事：產生 request_id、計時、記錄狀態碼。兩者分工是 Handler 負責「錯誤長什麼樣子」，Middleware 負責「追蹤每一個請求」。我的實作中 Handler 會把 `error_code`、`error_message` 放進 `request.state`，Middleware 最後再讀出來寫進 log，兩者靠這個串起來。

## 2. 為何需要 Request ID 與 Session ID 兩種識別碼？

Request ID 識別「單一一次 HTTP 請求」，每次都不同，用來對照使用者回報的錯誤和 log（回應 header 有 `X-Request-ID`，錯誤 JSON 也帶 `request_id`）。Session ID 識別「一位使用者的一段使用期間」，同一個 session 底下會有很多請求，所以 `api_sessions` 對 `api_logs` 是 1:N。只有 Request ID 看不出一個人做了哪些連續操作；只有 Session ID 又分不出同一個 session 內是哪一次請求出問題。目前我的 `session_id` 還是 NULL（尚未整合 Session 機制），所以查到的 log 都是匿名請求。

## 3. `async def` 與 BackgroundTasks 有何不同？

`async def` 是讓函式在等待 I/O（例如資料庫回覆）時把執行權讓出去，讓同一個進程可以先處理別的請求；但它仍然屬於這次請求的流程，如果在 Middleware 裡直接 `await save_log()`，回應就得等資料庫寫完才能送出。BackgroundTasks 是改變「什麼時候做」：回應先送給 Client，之後才執行 `save_log`。所以 `async` 解決的是等待時不浪費資源，BackgroundTasks 解決的是不讓 Log 寫入拖慢回應。非同步也不等於平行執行。

## 4. BackgroundTasks 是否保證 Log 一定成功寫入？

不保證。BackgroundTasks 跑在同一個應用程式進程裡，沒有持久化的佇列，也沒有重試。如果回應送出後、寫入完成前進程被關掉或當掉（例如 `--reload` 重啟、部署、當機），這筆 log 就消失了。我的 `save_log` 為了不影響 API，把所有例外都 `try/except` 吞掉，只用 `logger.exception` 印出來，所以資料庫寫入失敗時也不會有 log。一般除錯用的 log 可以接受這個風險，但如果是資安稽核紀錄，應該用 Message Queue 加獨立 Worker，或和業務資料放在同一個 transaction 提交。

## 5. 為何不應記錄 JWT、Cookie 與 Password？

因為 log 通常比正式資料更多人看得到（維運、除錯、備份、log 平台），保護也比較鬆。JWT、Session Cookie 只要被拿到，在有效期間內就能直接冒用使用者身分，不需要知道密碼；Password 被記錄則是明文洩漏，而且使用者常常在多個服務用同一組。所以我的 log 只存 method、path、status_code、耗時、error_code 等必要欄位，不存 Request Body 和 Authorization header，也不把 Traceback 回給 Client。另外 `path` 也要小心：如果網址的 query string 帶了 token，那也會洩漏，我目前只記 `request.url.path`，不含 query。

## 6. 如果 PostgreSQL 暫時無法連線，API 與 Logging 各會發生什麼情況？

要看那支 API 本身需不需要資料庫。需要資料庫的 API（例如查課程）會失敗，由 Exception Handler 回 500 `INTERNAL_ERROR` 的統一格式，真正的連線錯誤只留在伺服器 log。不需要資料庫的 API（例如 `/api/health`、我的測試 endpoint）仍然可以正常回應。Logging 這邊，因為 `save_log` 在回應送出之後才執行，而且被 `try/except` 包住，連線失敗只會在終端機印出 `Failed to save API log`，不會讓已經完成的回應失敗，但這段期間的 log 會遺失，因為沒有重試。另外每次寫 log 都重新建立連線，資料庫變慢時也會累積背景工作，正式系統應該改用 Connection Pool。

## 7. AI 產生的 Logging 程式碼有哪些潛在資安問題？

- **敏感資料外洩**：AI 很容易順手把整個 Request Body、Header 或例外訊息寫進 log，可能含密碼、token、SQL 錯誤細節；500 錯誤如果直接回傳例外字串，還會把內部資訊給 Client。
- **Log Injection**：使用者可在網址或內容放入換行或控制字元，偽造假的 log 行；所以只記必要欄位，不直接記錄完整輸入，並限制長度。
- **Session 被冒用**：Session ID 不等於身分驗證，若直接相信 Client 傳來的值，別人可以偽造或冒用；必須由 Server 產生並驗證簽章、設定過期。
- **Log 本身的保存與存取**：沒有保存期限、沒有存取權限控管，資料庫會無限成長，也會變成被攻擊的目標；`dev_user` 對 `api_logs` 我只給 `INSERT`，不給讀取。
- **可靠性**：BackgroundTasks 可能遺失 log，且 AI 範例直接設定 `response.background` 會覆蓋 endpoint 原本的背景工作。

本週我自己發現並修正的問題：
- **講義的資料表少了欄位**：3.2 的 `api_logs` 沒有 `request_id`、`level`、`duration_ms`、`error_code`，但程式會寫入這四欄，照做會出錯，所以建表時補上。
- **request_id 尚不存在**：Exception Handler 若直接讀 `request.state.request_id`，在 Middleware 設定它之前會當掉，我改成 `getattr(..., None)`。
- **前端讀不到錯誤訊息**：統一格式後 `detail` 欄位不見了，`webui/app.js` 要改讀 `error.message`，不然只會顯示「HTTP 404」。
- **psql 操作**：在 psql 內不能再打 `psql -U ... -f`，要用 `\i`；提示字元 `-#` 表示上一句 SQL 還沒結束，要先 `\r` 清掉。
- **時間精度**：耗時用 `round(..., 2)` 對應資料表 `NUMERIC(10,2)`。
- **用 SQL 驗證**：統計發現 `/api/root` 平均 217 ms 最慢（真的查資料庫）；`/courses/999` 要 23 ms，比其他錯誤慢，因為要產生並印出完整 Traceback。

# W11 AI 學習心得

本週把 FastAPI 包成 Docker 映像，用 `docker compose` 一鍵啟動，PostgreSQL 仍沿用 Windows 上原本的 `fastapi_dev`。我的電腦是實體 Windows 11，所以走 WSL 2 + Docker Desktop（Per-user、WSL 2 backend，不勾 Windows Containers）。以下結果都是我在本機實測的：`docker version` 同時有 Client 與 Server（`OS/Arch: linux/amd64`），`hello-world` 成功；容器啟動後 `/api/health` 回 `{"status":"ok"}`，網頁與 `/api/docs` 正常，`/api/courses` 查得到資料且花 108.96 ms，`api_logs` 也有寫入新紀錄。

## 1. 為何不直接在 Windows 建立 Windows container？

因為 Python／FastAPI 的世界幾乎都是 Linux：官方 `python:3.10-slim` 這類映像是 Linux，之後要部署的伺服器、雲端主機（講義的 Ubuntu VM）也都是 Linux，Linux 容器才能「換一台電腦照樣跑」。Windows container 只能跑在 Windows 主機上，等於把可攜性丟掉；映像也大很多（Windows 基底映像動輒好幾 GB，slim 版 Python 才一百多 MB）；很多套件和教學也只針對 Linux。安裝 Docker Desktop 時畫面也提醒 Windows Containers 有額外風險，需要 All-users 安裝才能用。所以在 Windows 上，正確做法是透過 WSL 2 跑 Linux 容器，而不是改用 Windows container。

## 2. 本週 AI 產生的設定中，自己發現、修正或驗證了哪些問題？

- **`requirements.txt` 不完整又是 UTF-16**：舊檔沒有 SQLAlchemy、psycopg、Authlib、PyJWT、itsdangerous、httpx，本機能跑只是因為 venv 裝過；容器只照檔案安裝，一定會 `ModuleNotFoundError`。而且之前用 PowerShell 5.1 的 `>` 存檔變成 UTF-16。我改用 `.\venv\Scripts\python -m pip freeze | Out-File -Encoding ascii requirements.txt` 重新產生。
- **講義路徑和我的專案不同**：講義的 webui 在 `C:\code\web\webui`，我的在專案裡的 `webui/`，而且我的 `FastAPI(...)` 沒有 `root_path`，所以只把 `PUBLIC_DIR` 改成 `Path(os.getenv("PUBLIC_DIRECTORY", str(BASE_DIR / "webui")))`，compose 的掛載來源也是 `./webui` 而不是 `../webui`。
- **Python 版本**：講義用 `python:3.14-slim`，但我的 venv 是 3.10，套件版本是在 3.10 下 freeze 的，所以改用 `python:3.10-slim`。
- **Event loop**：`run.bat` 的 `selector_loop_factory` 是 Windows 才需要的，Linux 容器直接用 `--loop asyncio`，也不使用 `--reload`。
- **`Dockerfile.txt`**：記事本自動加了副檔名，`docker build` 回 `open Dockerfile: no such file or directory`，改名後才成功。之後用 `notepad .dockerignore` 直接指定檔名建檔。
- **`.dockerignore`**：第一次 build 時 `.dockerignore` 是 `2B`，代表 `.env` 也被當成建置材料送出去；雖然 Dockerfile 只 COPY `app` 和 `requirements.txt`，但還是補上 `.dockerignore` 排除 `.env`、`venv`、`.git`、`*.sql` 等。
- **容器裡的 localhost**：`.env.docker` 的 `DATABASE_URL` 必須把 `localhost` 改成 `host.docker.internal`，否則容器會連到自己。`.gitignore` 的 `.env.*` 確保它不會被 commit。
- **Port 綁定**：講義寫 `"7777:7777"` 會開放給整個區網，我改成 `"127.0.0.1:7777:7777"` 只讓本機連。
- **`/api/health` 不代表資料庫正常**：所以另外用 `docker compose exec` 在容器裡直接連資料庫，得到 `('fastapi_dev', 'dev_user', IPv4Address('127.0.0.1'))`，再用 SQL 查 `api_logs` 確認有新紀錄，容器 log 也沒有寫入失敗訊息。
- **兩個方向的來源 IP**：PostgreSQL 看到容器的連線來自 `127.0.0.1`（Docker Desktop 把 `host.docker.internal` 轉回本機），所以 `pg_hba.conf` 不用改；反過來，容器看到瀏覽器的請求來自 `172.18.0.1`，那是 Docker 為 compose 專案建立的虛擬網路閘道。如果是講義的 Ubuntu VM 架構，來源會是 VM 的區網 IP，就要改 `pg_hba.conf` 和防火牆。
- **警告不等於錯誤**：容器 log 有 `AuthlibDeprecationWarning`（建議改用 httpx2），只是警告，不影響執行。

# W12 AI 學習心得

本週不再新增功能，而是把前 11 週的專案收尾：檢查 Secrets、補上 pytest、確認部署架構與 User Flow。以下結果都是我在本機實測的：`python -m pytest -v` 得到 `11 passed`（含 2 個 403 權限測試，以及 2 個對公開網址 `https://demo.wke.csie.ncnu.edu.tw/s115321520` 的 Smoke Test；未設定 `SMOKE_URL` 時這 2 個會自動 skip），`127.0.0.1:7777/api/health` 回 `{"status":"ok"}`，登入後 `notes` 回 200，系統頁的錯誤處理測試皆回統一 JSON 格式。

## 1. 為何 AI 對「/api/root 未驗證」只給 9/10 的信心？

因為「沒有驗證」是程式碼看得出來的事實（endpoint 沒有 `Depends(get_current_member)`），但「這些資料該不該公開」是業務判斷，程式本身無法證明。AI 能確定漏洞存在，卻不能確定影響有多大，所以修法是確定的、嚴重度保留一分。這提醒我 AI 的資安審查只能指出「可能的問題」，資料是否敏感、誰該看得到，還是要由開發者自己決定。我的 Notes API 已在 router 層加上 `dependencies=[Depends(get_current_member)]`，整組 CRUD 都需要 JWT。

## 2. 為何不能把密鑰的預設值寫在程式裡？

`os.getenv("JWT_SECRET_KEY", "某個預設值")` 看起來很方便，但程式碼會 push 到 GitHub，預設值等於公開。如果部署時忘了設定環境變數，程式不會報錯，而是默默用這個公開的值簽 JWT 和 Session cookie，別人就能自己偽造合法的登入憑證。正確做法是 fail fast：讀不到就 `raise RuntimeError`，讓程式啟動失敗，逼自己在部署時發現。另外用 `git ls-files` 和 `git log --all -- .env` 確認 `.env` 從來沒被 commit 過，因為 `.gitignore` 只能擋「還沒被追蹤」的檔案。

## 3. TestClient 和 Smoke Test 有什麼不同？

`TestClient` 在記憶體裡直接呼叫 FastAPI application，不用開 uvicorn、不經過網路，測的是「本機程式邏輯對不對」。Smoke Test 用 `httpx` 打真正部署後的公開網址，測的是「整條路（Proxy → Server → App）是不是真的通」。兩者互補：TestClient 全過不代表公開網址能用，反過來公開網址回 200 也不代表每個功能都正常，所以最後仍要手動走一次 User Flow，並用 DevTools 檢查 Console 與 Network。

## 4. 請 AI 產生測試時要注意什麼？

- **測試要對應目前的 API**：講義範例是 `from main import app`、`/health`，但我的專案是 `from app.main import app`、`/api/health`，照抄會直接 import 失敗。
- **不只測成功，也要測該擋的有擋住**：我測了未登入與假 Token 都要回 401，確認最後的修改沒有破壞權限檢查。
- **status code 與回應格式**：我的 Exception Handler 把錯誤統一成 `{"success": false, "error": {"code": ...}}`，所以斷言要檢查 `error.code == "HTTP_401"`，不能照抄 FastAPI 預設的 `detail`。
- **測試資料不要污染正式 DB**：我只寫唯讀的測試，不在測試裡新增或刪除筆記；但 `import app.main` 會執行 `create_all`，Middleware 也會寫 `api_logs`，所以跑測試時資料庫要開著，log 也會多出測試紀錄。
- **不要放真正的 Secret**：測試程式不寫任何密鑰，Smoke Test 的網址也用環境變數 `SMOKE_URL` 傳入。

## 5. 本週 AI 產生的程式碼中，自己發現、修正或驗證了哪些問題？

- **寫死的預設密鑰**：`main.py` 的 `SESSION_SECRET_KEY` 與 `security.py` 的 `JWT_SECRET_KEY` 都有寫死預設值，改成讀不到就拋錯。
- **`load_dotenv()` 的順序 bug**：改成 fail fast 後，`run.bat` 一啟動就出現 `RuntimeError: 缺少環境變數 JWT_SECRET_KEY`。追 Traceback 發現 `main.py` 先執行 `from app.routers import auth` → 載入 `security.py`，而 `load_dotenv()` 寫在後面，所以 `security.py` 讀取時 `.env` 根本還沒載入。也就是說之前一直在用程式碼裡公開的預設密鑰簽 JWT，只是因為有預設值所以沒壞。把 `load_dotenv()` 移到 `main.py` 最上方才真正修好，換密鑰後重新登入即可。
- **pytest 找不到**：`No module named pytest` 是因為終端機沒啟用 venv，用到系統的 Python 3.10。啟用 `venv\Scripts\Activate.ps1` 後安裝並更新 `requirements.txt`。
- **CORS 不需要設定**：我的前端 `webui` 由同一個 FastAPI 提供，前後端同 Origin，所以沒有加 CORS，也就沒有 `Allow-Origin: *` 的風險。
- **Backend 不直接暴露**：Docker 版綁定 `127.0.0.1:7777`，只讓本機連；對外展示則透過學校的 HTTPS Reverse Proxy 轉到 7777，使用者不直接連後端。
- **Console 紅字不等於 bug**：系統頁的 `courses/0`、`courses/abc`、`courses/999` 是刻意觸發 404 / 422 / 500 的錯誤處理測試，回應都有統一格式與 `request_id`。
- **補上 403 權限檢查**：原本只有 401（沒登入擋下），但只要登入就能修改、刪除「所有人」的筆記。我在 `notes` 加上 `owner_id` 記錄建立者，修改與刪除前用 `ensure_owner()` 檢查，不是本人就回 403。舊筆記 `owner_id` 為 NULL，視為共用筆記，避免既有資料突然無法編輯。測試用 `app.dependency_overrides` 把 `get_current_member` 換成指定的假會員，不用真的登入 Google 就能測「別人改 → 403、本人改 → 200」，測完自動刪除測試筆記，不污染資料庫。
- **`create_all` 不會改舊表**：新增欄位後必須手動 `ALTER TABLE`。用 API 的 `dev_user` 執行時出現 `must be owner of table notes`，因為 W10 只給它最小權限；改用 `postgres` 管理員執行才成功，也確認了平常 API 帳號無法修改資料表結構是正確的設計。
- **公開網址 502**：本機 `127.0.0.1:7777` 正常，但學校網址回 502，代表 Proxy 連不到我的電腦而不是程式錯誤。我在校外用 VPN（IP `10.99.1.138`），與 Proxy 原本轉發的位址不同，請助教調整後 Smoke Test 即通過。也學到在自己電腦開自己的 IP 一定會通，不能用來證明外部連得進來。
- **警告不等於錯誤**：pytest 的 4 個 warnings 都是套件的 DeprecationWarning（httpx2、Pydantic class-based config），不影響執行。
