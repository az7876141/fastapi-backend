import math
from typing import Any

import psycopg
from fastapi import APIRouter, Depends, Query

from app.api.subclass import get_db_connection

router = APIRouter(prefix="/api/courses", tags=["W09 Courses"])


@router.get("")
def list_courses(
    page: int = Query(1, ge=1),
    size: int = Query(10, ge=1, le=100),
    department: str | None = None,
    keyword: str | None = None,
    connection: psycopg.Connection = Depends(get_db_connection),
) -> dict[str, Any]:
    conditions: list[str] = []
    params: list[Any] = []

    if department:
        conditions.append("department = %s")
        params.append(department)

    if keyword and keyword.strip():
        conditions.append("name ILIKE %s")
        params.append(f"%{keyword.strip()}%")

    where_sql = (" WHERE " + " AND ".join(conditions)) if conditions else ""
    offset = (page - 1) * size

    with connection.cursor() as cur:
        cur.execute("SELECT COUNT(*) AS total FROM public.v_course_details" + where_sql, params)
        total = cur.fetchone()["total"]

        cur.execute(
            "SELECT id, code, name, department, department_name, credits "
            "FROM public.v_course_details" + where_sql +
            " ORDER BY id LIMIT %s OFFSET %s",
            params + [size, offset],
        )
        items = cur.fetchall()

    return {
        "items": items,
        "total": total,
        "page": page,
        "size": size,
        "total_pages": math.ceil(total / size),
    }