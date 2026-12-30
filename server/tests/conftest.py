import base64
import os
import sqlite3
from datetime import UTC

import pyotp
import pytest
from fastapi.testclient import TestClient

from app import queries
from app.core import clock, db
from app.domain import entitlements, snapshot, throttle
from app.main import app

PASSWORD = "correct horse battery"
_connections: list[sqlite3.Connection] = []


def connect() -> sqlite3.Connection:
    """The test database, for a test's own reads and writes; closed after the test
    (`with con:` commits but never closes)."""
    con = sqlite3.connect(db.db_path())
    _connections.append(con)
    return con


def entitle_content(con: sqlite3.Connection) -> None:
    """Videos and books a test wrote by SQL: those without a copyright get "kanninkan", and all
    of them the read entitlements their copyright needs (the app computes them at each write)."""
    for table in ("video", "book"):
        con.execute(f'UPDATE "{table}" SET "copyright" = \'kanninkan\' WHERE "copyright" IS NULL')
        con.execute(
            f'INSERT OR IGNORE INTO "{table}_entitlement" SELECT x."id", e."id" FROM "{table}" x'
            ' JOIN "entitlement" e WHERE e."action" = \'read\''
            ' AND x."copyright" IN (SELECT "value" FROM json_each(e."rule", \'$.copyright\'))'
        )


@pytest.fixture(autouse=True)
def no_background_services(monkeypatch):
    """No tusd process, no encoding thread: tests drive the encoder themselves."""
    monkeypatch.setenv("VIDEONINJA_TUSD", "0")
    monkeypatch.setenv("VIDEONINJA_ENCODER", "0")


@pytest.fixture(autouse=True)
def server_zone_utc(monkeypatch):
    """The server's timezone (dates written without a browser request), whatever the host's.
    Not by setting TZ: the process keeps its own (pyotp's TOTP codes would be off)."""
    monkeypatch.setattr(clock, "server_zone", lambda: UTC)


@pytest.fixture(autouse=True)
def no_precompression(request, monkeypatch):
    """Brotli + Zopfli of the whole catalogue take about a second per snapshot: only
    the tests marked `compress` precompress (production always does)."""
    if not request.node.get_closest_marker("compress"):
        monkeypatch.setattr(snapshot, "_compress", lambda path: None)


@pytest.fixture(autouse=True)
def no_throttle_carried_over():
    """Credential failures are counted in memory, per address: each test starts at zero."""
    throttle.reset()
    yield
    throttle.reset()


@pytest.fixture(autouse=True)
def every_entitlement(request, monkeypatch):
    """Users see only what their groups' entitlements allow, and a new user is in no group: the
    tests written before entitlements (and those not about them) put every user the app makes
    into the seeded group "senpai" (every entitlement). Tests marked `ungrouped` don't."""
    if request.node.get_closest_marker("ungrouped"):
        yield
        return
    insert_user = queries.users.insert_user

    def insert_in_senpai(con: sqlite3.Connection, *args: object, **kwargs: object) -> int:
        user_id = insert_user(con, *args, **kwargs)  # type: ignore[arg-type]
        con.execute('INSERT INTO "user_has_group" SELECT ?, "id" FROM "group" WHERE "name" = \'senpai\'', (user_id,))
        queries.entitlements.recompute_users(con, [user_id])
        return user_id

    monkeypatch.setattr(queries.users, "insert_user", insert_in_senpai)
    yield
    entitlements.flush()


@pytest.fixture(autouse=True)
def close_connections():
    yield
    while _connections:
        _connections.pop().close()


@pytest.fixture(autouse=True)
def key_file(tmp_path, monkeypatch):
    path = tmp_path / "videoninja_key"
    path.write_text(base64.b64encode(os.urandom(32)).decode())
    monkeypatch.setenv("VIDEONINJA_DB_KEY_FILE", str(path))
    return path


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("VIDEONINJA_DB", str(tmp_path / "videoninja.db"))
    # https: the session cookie is Secure, so it is only sent back over https.
    with TestClient(app, base_url="https://testserver") as c:
        yield c


def run_setup(client) -> str:
    """Complete the wizard; return the admin's TOTP secret."""
    token = client.app.state.setup_token
    secret = client.post("/api/setup/totp", json={"token": token, "username": "admin"}).json()["secret"]
    r = client.post(
        "/api/setup/complete",
        json={
            "token": token,
            "username": "admin",
            "name": "Admin",
            "password": PASSWORD,
            "totp_secret": secret,
            "totp_code": pyotp.TOTP(secret).now(),
        },
    )
    assert r.status_code == 200, r.text
    return secret


@pytest.fixture
def admin_secret(client) -> str:
    return run_setup(client)
