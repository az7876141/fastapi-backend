import os
from pathlib import Path
from dotenv import load_dotenv

# W12：必須最先載入 .env，後面 import 的模組（如 security.py）才讀得到環境變數
load_dotenv()

from fastapi import APIRouter, FastAPI, HTTPException, Response
from fastapi.openapi.docs import get_swagger_ui_html
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from starlette.middleware.sessions import SessionMiddleware

# 引入各週建立的路由模組
from app.routers import auth
from app.api import notes, views
from app.api.subclass import public_router, member_router  # W08 引入剛才建立的 subclass 路由

from app.core.database import Base, engine
from app.api import courses #W9

#w10
import logging
from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException
import time
import uuid
from fastapi import BackgroundTasks
from app.logging_db import save_log

# 1. 讀取資料庫連線字串（.env 已在檔案最上方載入）
DATABASE_URL = os.getenv("DATABASE_URL")

# 2. 自動在 PostgreSQL 建立 notes 資料表（若已存在會自動略過）
Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="My Backend API & Web App",
    docs_url=None,  # 停用預設的 /docs，改用下方自訂的相對路徑 Swagger UI
    openapi_url="/api/openapi.json",  # 讓 API 規格文件統一在 /api 底下
)

logger = logging.getLogger("api")


def error_response(request, status, code, message):
  request.state.error_code = code
  request.state.error_message = message
  request_id = getattr(request.state, "request_id", None)

  return JSONResponse(
    status_code=status,
    content={
      "success": False,
      "error": {
        "code": code,
        "message": message
      },
      "request_id": str(request_id) if request_id else None
    }
  )


@app.exception_handler(StarletteHTTPException)
async def http_error(request: Request, exc):
  return error_response(request, exc.status_code, f"HTTP_{exc.status_code}", str(exc.detail))


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc):
  return error_response(request, 422, "VALIDATION_ERROR", "請求參數驗證失敗")


@app.exception_handler(Exception)
async def unexpected_error(request: Request, exc):
  logger.error(
    "Unhandled error: request_id=%s",
    getattr(request.state, "request_id", "unknown"),
    exc_info=(type(exc), exc, exc.__traceback__)
  )
  return error_response(request, 500, "INTERNAL_ERROR", "伺服器內部錯誤")

@app.middleware("http")
async def logging_middleware(request: Request, call_next):
  start = time.perf_counter()

  request.state.request_id = uuid.uuid4()
  request.state.error_code = None
  request.state.error_message = None
  # 目前先示範匿名請求，之後登入整合時再從 Session 取得
  request.state.session_id = None

  try:
    response = await call_next(request)
  except Exception:
    logger.exception("Request failed: %s", request.state.request_id)
    response = error_response(request, 500, "INTERNAL_ERROR", "伺服器內部錯誤")

  duration = round((time.perf_counter() - start) * 1000, 2)
  status = response.status_code

  level = (
    "ERROR" if status >= 500
    else "WARNING" if status >= 400
    else "INFO"
  )

  log_data = {
    "session_id": request.state.session_id,
    "request_id": request.state.request_id,
    "level": level,
    "method": request.method,
    "path": request.url.path,
    "status_code": status,
    "duration_ms": duration,
    "error_code": request.state.error_code,
    "message": request.state.error_message
  }

  tasks = BackgroundTasks()
  tasks.add_task(save_log, log_data)
  response.background = tasks

  response.headers["X-Request-ID"] = str(request.state.request_id)
  return response

# 讀取 Session 密鑰
SESSION_SECRET_KEY = os.getenv("SESSION_SECRET_KEY")
if not SESSION_SECRET_KEY:
  raise RuntimeError("缺少環境變數 SESSION_SECRET_KEY")

# 掛載 Session 中介軟體（必須掛在 app 最前面，以支援 OAuth state 驗證）
app.add_middleware(SessionMiddleware, secret_key=SESSION_SECRET_KEY)

# 取得專案根目錄下的 webui 資料夾絕對路徑
BASE_DIR = Path(__file__).resolve().parent.parent
PUBLIC_DIR = Path(os.getenv("PUBLIC_DIRECTORY", str(BASE_DIR / "webui")))

# 掛載靜態資源與首頁
if PUBLIC_DIR.exists():
  app.mount("/static", StaticFiles(directory=str(PUBLIC_DIR)), name="static")

@app.get("/")
async def serve_index():
  return FileResponse(PUBLIC_DIR / "index.html")

# --- 基礎健康檢查與版本端點 ---
@app.get("/api/health")
def health_check():
  return {"status": "ok"}

@app.get("/api/version")
def get_version():
  return {"version": "0.1.0"}

@app.get("/courses/{course_id}")
async def get_course(course_id: int):
  if course_id == 0:
    raise HTTPException(status_code=404, detail="Course not found")
  if course_id == 999:
    raise RuntimeError("Simulated server failure")
  return {"id": course_id, "name": "Web Programming"}

# --- 自訂 Swagger UI（支援反向代理相對路徑） ---
@app.get("/api/docs", include_in_schema=False)
def swagger_ui():
  # 使用相對路徑，部署在 /s學號/api/docs 時仍能正確抓到 openapi.json
  return get_swagger_ui_html(
      openapi_url="openapi.json",
      title=app.title + " - Swagger UI",
  )

# --- 掛載路由 ---
# 掛載 W06/W07 認證路由
app.include_router(auth.router)

# 掛載 W04 筆記 CRUD 路由 
app.include_router(notes.router)

# 掛載 W05 Database Views 路由
app.include_router(views.router)

# 掛載 W08 模組化分類目錄路由 (Reuse)
app.include_router(public_router)
app.include_router(member_router)

# 掛載 W09 課程分頁查詢路由
app.include_router(courses.router)

# 掛載空的一般 API 路由（備用）
api_router = APIRouter(prefix="/api")
app.include_router(api_router)