import os
import httpx
import pytest

BASE_URL = os.getenv("SMOKE_URL")

# 沒設定網址時跳過，避免平常跑 pytest 失敗
pytestmark = pytest.mark.skipif(not BASE_URL, reason="未設定 SMOKE_URL")


def test_website_is_online():
    response = httpx.get(BASE_URL + "/", timeout=10)
    assert response.status_code == 200


def test_public_health_api():
    response = httpx.get(BASE_URL + "/api/health", timeout=10)
    assert response.status_code == 200
    assert response.json()["status"] == "ok"