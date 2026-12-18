from fastapi.testclient import TestClient

from app.main import app
from app.core.database import SessionLocal
from app.core.security import get_current_member
from app.models.note import Note

client = TestClient(app)

# 用負數 id 代表「測試用的假會員」，不會和真實 member 衝突
OWNER_ID = -1
OTHER_ID = -2


def login_as(member_id):
    # dependency_overrides：測試時把「驗證 JWT」換成直接回傳指定會員，不需要真的登入 Google
    app.dependency_overrides[get_current_member] = lambda: {"id": member_id}


def create_test_note():
    db = SessionLocal()
    note = Note(title="W12 權限測試", content="pytest 建立，測完自動刪除", owner_id=OWNER_ID)
    db.add(note)
    db.commit()
    db.refresh(note)
    db.close()
    return note.id


def delete_test_note(note_id):
    db = SessionLocal()
    note = db.get(Note, note_id)
    if note:
        db.delete(note)
        db.commit()
    db.close()


# 1. 別人不能修改 / 刪除我的筆記 (403)
def test_other_member_cannot_modify_note_returns_403():
    note_id = create_test_note()
    try:
        login_as(OTHER_ID)

        response = client.put(f"/api/notes/{note_id}", json={"title": "偷改"})
        assert response.status_code == 403
        assert response.json()["error"]["code"] == "HTTP_403"

        response = client.delete(f"/api/notes/{note_id}")
        assert response.status_code == 403
    finally:
        app.dependency_overrides.clear()
        delete_test_note(note_id)


# 2. 擁有者本人可以修改 (200)，確認 403 沒有誤擋
def test_owner_can_update_own_note():
    note_id = create_test_note()
    try:
        login_as(OWNER_ID)

        response = client.put(f"/api/notes/{note_id}", json={"title": "本人修改"})
        assert response.status_code == 200
        assert response.json()["title"] == "本人修改"
    finally:
        app.dependency_overrides.clear()
        delete_test_note(note_id)
