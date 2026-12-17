import os
from pathlib import Path
from dotenv import load_dotenv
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

# 1. 讀取 .env 設定檔與資料庫連線字串
load_dotenv()
DATABASE_URL = os.getenv("DATABASE_URL")

# 2. 自動在 PostgreSQL 建立 notes 資料表（若已存在會自動略過）
Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="My Backend API & Web App",
    docs_url=None,  # 停用預設的 /docs，改用下方自訂的相對路徑 Swagger UI
    openapi_url="/api/openapi.json",  # 讓 API 規格文件統一在 /api 底下
)

# 讀取 Session 密鑰
SESSION_SECRET_KEY = os.getenv("SESSION_SECRET_KEY", "fallback-session-key-random")

# 掛載 Session 中介軟體（必須掛在 app 最前面，以支援 OAuth state 驗證）
app.add_middleware(SessionMiddleware, secret_key=SESSION_SECRET_KEY)

# 取得專案根目錄下的 webui 資料夾絕對路徑
BASE_DIR = Path(__file__).resolve().parent.parent
PUBLIC_DIR = BASE_DIR / "webui"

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