import os
import logging
import psycopg
from dotenv import load_dotenv

load_dotenv()

logger = logging.getLogger("api")
DATABASE_URL = os.environ["DATABASE_URL"]


async def save_log(data):
  try:
    async with await psycopg.AsyncConnection.connect(DATABASE_URL) as conn:
      async with conn.cursor() as cur:
        await cur.execute("""
          INSERT INTO api_logs (
            session_id, request_id, level, method, path,
            status_code, duration_ms, error_code, message
          )
          VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
        """, (
          data["session_id"],
          data["request_id"],
          data["level"],
          data["method"],
          data["path"],
          data["status_code"],
          data["duration_ms"],
          data["error_code"],
          data["message"]
        ))
  except Exception:
    logger.exception("Failed to save API log")