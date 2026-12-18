from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


# 1. 健康檢查：Server 有活著
def test_health():
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


# 2. 版本端點
def test_version():
    response = client.get("/api/version")
    assert response.status_code == 200
    assert "version" in response.json()


# 3. 沒登入就存取 notes，應該被擋下 (401)
def test_notes_without_login_returns_401():
    response = client.get("/api/notes")
    assert response.status_code == 401
    body = response.json()
    assert body["success"] is False
    assert body["error"]["code"] == "HTTP_401"


# 4. 帶假的 Token，也應該被擋下 (401)
def test_notes_with_fake_token_returns_401():
    response = client.get(
        "/api/notes",
        headers={"Authorization": "Bearer fake.token.value"},
    )
    assert response.status_code == 401


# 5. 找不到資料 (404)
def test_course_not_found_returns_404():
    response = client.get("/courses/0")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "HTTP_404"