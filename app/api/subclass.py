import os
from typing import Any, Literal
from fastapi import APIRouter, Depends
import psycopg
from psycopg import sql
from psycopg.rows import dict_row
from dotenv import load_dotenv

load_dotenv()
DATABASE_URL = os.getenv("DATABASE_URL")

def get_db_connection():
    with psycopg.connect(DATABASE_URL, row_factory=dict_row) as conn:
        yield conn

# 建立兩個 Router：一個給公開首頁，一個給會員功能
public_router = APIRouter(prefix="/api/root", tags=["W08 Public Subclass"])
member_router = APIRouter(prefix="/api/subclass", tags=["W08 Member Subclass"])

# ==========================================
# 共用查詢函式 (Reuse Data View)
# ==========================================
def get_subclasses_by_pcid(
    connection: psycopg.Connection,
    pcid: int,
    order_by: Literal["cid", "n"],
) -> list[dict[str, Any]]:
    """依 parent class ID 回傳子分類清單，並依指定欄位動態排序"""
    query = sql.SQL(
        "SELECT * FROM public.eer_subclass WHERE pcid = %s ORDER BY {}"
    ).format(sql.Identifier(order_by))
    
    with connection.cursor() as cursor:
        cursor.execute(query, (pcid,))
        return cursor.fetchall()

# ==========================================
# 公開 API 端點 (不須登入)
# ==========================================
@public_router.get("")
def read_root_subclasses(
    connection: psycopg.Connection = Depends(get_db_connection),
) -> list[dict[str, object]]:
    """首頁：回傳根節點（pcid=0）底下的 subclass，依照物件數 (n) 排序。"""
    return get_subclasses_by_pcid(connection, 0, "n")

@public_router.get("/co/{cid}")
def read_eer_co(
    cid: int, 
    connection: psycopg.Connection = Depends(get_db_connection)
) -> list[dict[str, Any]]:
    """點擊分類後：透過 cid 查詢底下所有的物件明細。"""
    query = "SELECT * FROM public.eer_co WHERE cid = %s ORDER BY oid"
    with connection.cursor() as cursor:
        cursor.execute(query, (cid,))
        return cursor.fetchall()

# ==========================================
# 會員 API 端點 (需登入)
# ==========================================
@member_router.get("/pcid/{id}")
def read_subclasses_by_pcid(
    id: int,
    connection: psycopg.Connection = Depends(get_db_connection),
) -> list[dict[str, object]]:
    """個人主控台：依照 parent class id 回傳所有 subclass，依照 cid 排序。"""
    return get_subclasses_by_pcid(connection, id, "cid")