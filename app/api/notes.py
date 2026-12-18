from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.note import Note
from app.schemas.note import NoteCreate, NoteResponse
# 1. 引入剛剛寫好的登入驗證保護函式
from app.core.security import get_current_member

# 2. 關鍵修改：在 router 加上 dependencies=[Depends(get_current_member)]
# 這樣整組筆記 API 都會受到 JWT 通行證的保護！
router = APIRouter(
    prefix="/api/notes",
    tags=["筆記管理 (Notes CRUD)"],
    dependencies=[Depends(get_current_member)],
)


# 1. 取得所有筆記清單 (Read All)
@router.get("", response_model=List[NoteResponse])
def get_all_notes(db: Session = Depends(get_db)):
    notes = db.query(Note).all()
    return notes

# 2. 依 ID 取得單筆筆記 (Read One)
@router.get("/{note_id}", response_model=NoteResponse)
def get_note_by_id(note_id: int, db: Session = Depends(get_db)):
    note = db.query(Note).filter(Note.id == note_id).first()
    if not note:
        raise HTTPException(status_code=404, detail=f"找不到 ID 為 {note_id} 的筆記")
    return note

# W12：Authorization 檢查。有登入（401 已由 router 擋下）不代表能改別人的筆記。
# 舊筆記 owner_id 為 NULL，視為共用筆記，任何登入者都可修改。
def ensure_owner(note: Note, member: dict):
    if note.owner_id is not None and note.owner_id != member["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="只能修改或刪除自己的筆記")


# 3. 新增一筆筆記 (Create)
@router.post("", response_model=NoteResponse, status_code=status.HTTP_201_CREATED)
def create_note(
    note_in: NoteCreate,
    db: Session = Depends(get_db),
    member: dict = Depends(get_current_member),
):
    # 記錄建立者，之後用來判斷能不能修改 / 刪除
    new_note = Note(title=note_in.title, content=note_in.content, owner_id=member["id"])
    db.add(new_note)
    db.commit()
    db.refresh(new_note)
    return new_note

# 4. 修改筆記 (Update)
@router.put("/{note_id}", response_model=NoteResponse)
def update_note(
    note_id: int,
    note_in: NoteCreate,
    db: Session = Depends(get_db),
    member: dict = Depends(get_current_member),
):
    note = db.query(Note).filter(Note.id == note_id).first()
    if not note:
        raise HTTPException(status_code=404, detail=f"找不到 ID 為 {note_id} 的筆記")
    ensure_owner(note, member)
    
    note.title = note_in.title
    note.content = note_in.content
    db.commit()
    db.refresh(note)
    return note

# 5. 刪除筆記 (Delete)
@router.delete("/{note_id}")
def delete_note(
    note_id: int,
    db: Session = Depends(get_db),
    member: dict = Depends(get_current_member),
):
    note = db.query(Note).filter(Note.id == note_id).first()
    if not note:
        raise HTTPException(status_code=404, detail=f"找不到 ID 為 {note_id} 的筆記")
    ensure_owner(note, member)
    
    db.delete(note)
    db.commit()
    return {"status": "success", "message": f"ID 為 {note_id} 的筆記已成功刪除"}