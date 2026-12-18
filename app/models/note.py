from datetime import datetime
from sqlalchemy import Column, Integer, String, Text, DateTime
from app.core.database import Base

# 定義 Note 模型，對應資料庫裡的 notes 資料表
class Note(Base):
    __tablename__ = "notes"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(100), nullable=False)
    content = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    # W12：筆記擁有者（member.id）；舊筆記為 NULL，視為共用筆記
    owner_id = Column(Integer, nullable=True, index=True)