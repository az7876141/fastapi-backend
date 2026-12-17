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
